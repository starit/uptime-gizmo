const { R } = require("redbean-node");
const { cloudPublicTargetPolicyEnabled } = require("../cloud-target-policy");
const { getChainId } = require("../modules/web3-rpc");
const { getFallbackIDs } = require("../modules/web3-fallback");

/**
 * Validate a connection string without reflecting its contents to the caller.
 * @param {string} raw endpoint
 * @param {string[]} protocols allowed schemes
 * @throws {Error} if the endpoint is invalid
 * @returns {void}
 */
function endpoint(raw, protocols) {
    if (!URL.canParse(raw) || !protocols.includes(new URL(raw).protocol) || !new URL(raw).hostname) {
        throw new Error("Invalid integration endpoint");
    }
}

/**
 * Validate the merged row. Only probe a network when given a new RPC URL.
 * @param {string} table integration table
 * @param {object} bean existing or new row
 * @param {object} changes parsed columns
 * @returns {Promise<void>}
 */
async function validate(table, bean, changes) {
    if (table === "proxy") {
        const targetChanged = [ "host", "protocol", "port", "username" ].some((key) => key in changes && bean[key] !== changes[key]);
        if (targetChanged && bean.password && !("password" in changes)) {
            throw new Error("Provide password again or clear it when changing the proxy destination");
        }
    }
    for (const [ key, value ] of Object.entries(changes)) {
        bean[key] = value;
    }
    if (table === "proxy") {
        if (!bean.host || !/^(?:[\w.-]+|\[[\da-f:]+\])$/i.test(bean.host) || !(bean.port >= 1 && bean.port <= 65535)) {
            throw new Error("Invalid proxy host or port");
        }
        if (bean.auth && (!bean.username || !bean.password)) {
            throw new Error("Proxy authentication requires username and password");
        }
        return;
    }
    if (!bean.name?.trim()) {
        throw new Error("name is required");
    }
    if (table === "docker_host") {
        if (bean.docker_type === "socket") {
            if (!bean.docker_daemon?.startsWith("/")) {
                throw new Error("Expected an absolute Docker socket path");
            }
        } else {
            endpoint(bean.docker_daemon, [ "tcp:", "http:", "https:" ]);
        }
    } else if (table === "remote_browser") {
        endpoint(bean.url, [ "ws:", "wss:", "http:", "https:" ]);
    } else if ("rpc_url" in changes) {
        endpoint(bean.rpc_url, [ "http:", "https:" ]);
        let chain;
        try {
            chain = await getChainId(bean.rpc_url, 15000);
        } catch {
            throw new Error("Cannot verify the RPC chain ID");
        }
        if (bean.chain_id && String(bean.chain_id) !== chain) {
            throw new Error("Create a separate network for a different chain");
        }
        bean.chain_id = chain;
    }
}

/**
 * Also account for the ordered fallback list which is stored as JSON.
 * @param {object} config trusted integration description
 * @param {number} id resource id
 * @returns {Promise<boolean>} whether a monitor references the row
 */
async function inUse(config, id) {
    if (await R.findOne("monitor", config.column + " = ?", [ id ])) {
        return true;
    }
    if (config.table !== "web3_network") {
        return false;
    }
    const monitors = await R.getAll("SELECT web3_fallback_network_id, web3_fallback_network_ids FROM monitor WHERE web3_fallback_network_id IS NOT NULL OR web3_fallback_network_ids IS NOT NULL");
    return monitors.some((row) => getFallbackIDs(row).includes(id));
}

/**
 * Register owner-scoped CRUD with the same projections on every response.
 * @param {object[]} configs trusted resource metadata
 * @param {object} helpers v1 router dependencies
 * @returns {void}
 */
function register(configs, helpers) {
    const { router, apiAuth, requireWrite, route, parseWith, projectWith, badRequest, notify } = helpers;
    for (const config of configs) {
        const { path, table, fields, defaults } = config;
        const project = (row) => projectWith(fields, row);
        const handler = route(async (req, res) => {
            const owner = req.principal?.estateID;
            const create = req.method === "POST";
            const id = Number(req.params.id);
            if (!owner) {
                return res.status(403).json({ ok: false, error: { code: "forbidden", message: "An estate is required" } });
            }
            const bean = create ? R.dispense(table) : Number.isSafeInteger(id) && await R.findOne(table, "id = ? AND user_id = ?", [ id, owner ]);
            if (!bean) {
                return res.status(404).json({ ok: false, error: { code: "not_found", message: "No such integration" } });
            }
            if (req.method === "GET" || req.method === "HEAD") {
                return res.json({ ok: true, data: project(bean) });
            }
            if (req.method === "DELETE") {
                if (await inUse(config, id)) {
                    return res.status(409).json({ ok: false, error: { code: "in_use", message: "Detach this integration from monitors first" } });
                }
                await R.trash(bean);
                await notify(table, owner);
                return res.json({ ok: true, data: { deleted: [ id ] } });
            }
            if (cloudPublicTargetPolicyEnabled()) {
                return res.status(403).json({
                    ok: false, error: { code: "target_policy", message: "This instance only allows direct public HTTP targets" },
                });
            }
            if (create) {
                bean.user_id = owner;
                for (const [ key, value ] of Object.entries(defaults)) {
                    bean[key] = value;
                }
            }
            try {
                const changes = parseWith(fields, req.body, !create);
                await validate(table, bean, changes);
            } catch (error) {
                return badRequest(res, error);
            }
            await R.store(bean);
            await notify(table, owner);
            return res.status(create ? 201 : 200).json({ ok: true, data: project(bean) });
        });
        router.post(path, apiAuth, requireWrite, handler);
        router.get(path + "/:id", apiAuth, handler);
        router.patch(path + "/:id", apiAuth, requireWrite, handler);
        router.delete(path + "/:id", apiAuth, requireWrite, handler);
    }
}

/**
 * Extend the existing list operations with matching item and mutation schemas.
 * @param {object[]} configs resource metadata
 * @param {object} paths OpenAPI paths
 * @param {object} helpers v1 schema helpers
 * @returns {void}
 */
function describeResources(configs, paths, helpers) {
    const { schemaFor, envelope, requestBody, idParam, authed } = helpers;
    for (const { path, label, fields } of configs) {
        const { read, write } = schemaFor(fields);
        const item = { type: "object", properties: read };
        const response = { description: label, content: envelope(item) };
        const scoped = { security: authed, parameters: [ idParam ] };
        const missing = { 404: { description: "No such integration" } };
        const invalid = { 400: { description: "Invalid configuration" } };
        paths[path].get.responses[200].content = envelope({ type: "array", items: item });
        paths[path].post = {
            summary: "Create " + label,
            security: authed,
            requestBody: requestBody({ type: "object", ...write }),
            responses: { 201: response, ...invalid },
        };
        paths[path + "/{id}"] = {
            get: { summary: "Get " + label, ...scoped, responses: { 200: response, ...missing } },
            patch: {
                summary: "Update " + label,
                ...scoped,
                requestBody: requestBody({ type: "object", properties: write.properties }),
                responses: { 200: response, ...invalid, ...missing },
            },
            delete: {
                summary: "Delete " + label,
                ...scoped,
                responses: { 200: { description: "Deleted" }, 409: { description: "Referenced by monitors" }, ...missing },
            },
        };
    }
}

module.exports = { register, describeResources };
