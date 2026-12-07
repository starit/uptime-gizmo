/**
 * src modules compiled by tsconfig-backend.json: each has a .ts source the
 * frontend imports and a CommonJS .js build the backend requires.
 */
const SHARED_COMMONJS_BUILDS = [
    "util",
    "badge-constants",
    "llm-providers",
    "util-version-match",
    "tag-color",
    "monitor-identity",
];

module.exports = {
    ignorePatterns: [
        "test/*.js",
        "server/modules/*",
        "src/util.js",
        "src/llm-providers.js",
        "src/util-version-match.js",
        "src/tag-color.js",
        "src/monitor-identity.js",
    ],
    root: true,
    env: {
        browser: true,
        commonjs: true,
        es2020: true,
        node: true,
    },
    extends: [
        "eslint:recommended",
        "plugin:vue/vue3-recommended",
        "plugin:vue-scoped-css/vue3-recommended",
        "plugin:jsdoc/recommended-error",
        "prettier", // Disables ESLint formatting rules that conflict with Prettier
    ],
    parser: "vue-eslint-parser",
    parserOptions: {
        parser: "@typescript-eslint/parser",
        sourceType: "module",
        requireConfigFile: false,
    },
    plugins: ["jsdoc", "@typescript-eslint"],
    rules: {
        yoda: "error",
        eqeqeq: ["warn", "smart"],
        camelcase: [
            "warn",
            {
                properties: "never",
                ignoreImports: true,
            },
        ],
        "no-unused-vars": [
            "warn",
            {
                args: "none",
            },
        ],
        "vue/max-attributes-per-line": "off",
        "vue/singleline-html-element-content-newline": "off",
        "vue/html-self-closing": "off",
        "vue/require-component-is": "off", // not allow is="style" https://github.com/vuejs/eslint-plugin-vue/issues/462#issuecomment-430234675
        "vue/attribute-hyphenation": "off", // This change noNL to "no-n-l" unexpectedly
        "vue/multi-word-component-names": "off",
        "vue-scoped-css/no-unused-selector": "warn",
        curly: "error",
        "no-var": "error",
        "no-throw-literal": "error",
        "no-constant-condition": [
            "error",
            {
                checkLoops: false,
            },
        ],
        //"no-console": "warn",
        "no-extra-boolean-cast": "off",
        "no-unneeded-ternary": "error",
        //"prefer-template": "error",
        "no-empty": [
            "error",
            {
                allowEmptyCatch: true,
            },
        ],
        "no-control-regex": "off",
        "one-var": ["error", "never"],
        "max-statements-per-line": ["error", { max: 1 }],
        "jsdoc/check-tag-names": [
            "error",
            {
                definedTags: ["link"],
            },
        ],
        "jsdoc/no-undefined-types": "off",
        "jsdoc/no-defaults": ["error", { noOptionalParamNames: true }],
        "jsdoc/require-throws": "warn",
        "jsdoc/require-jsdoc": [
            "error",
            {
                require: {
                    FunctionDeclaration: true,
                    MethodDefinition: true,
                },
            },
        ],
        "jsdoc/no-blank-block-descriptions": "error",
        "jsdoc/require-returns-description": "warn",
        "jsdoc/require-returns-check": ["error", { reportMissingReturnForUndefinedTypes: false }],
        "jsdoc/require-returns": [
            "warn",
            {
                forceRequireReturn: true,
                forceReturnsWithAsync: true,
            },
        ],
        "jsdoc/require-param-type": "warn",
        "jsdoc/require-param-description": "warn",
    },
    overrides: [
        // Shared modules in src ship a committed CommonJS build for the backend
        // next to the TypeScript source. Vite resolves ".js" before ".ts", so an
        // extensionless import - or one naming the ".js" build - hands the
        // frontend a module with no ESM named exports. Production builds convert
        // CommonJS and stay green, so only the dev server breaks - hence a lint
        // rule. Add a module here when you add it to tsconfig-backend.json.
        {
            files: ["src/**/*.vue", "src/**/*.ts", "src/**/*.js"],
            excludedFiles: [...SHARED_COMMONJS_BUILDS.map((name) => `src/${name}.*`)],
            rules: {
                "no-restricted-imports": [
                    "error",
                    {
                        patterns: [
                            {
                                group: SHARED_COMMONJS_BUILDS.flatMap((name) => [`**/${name}`, `**/${name}.js`]),
                                message:
                                    'Name the .ts source explicitly (e.g. "../util.ts"). The .js file, and an extensionless import, resolve to the CommonJS build meant for the backend.',
                            },
                        ],
                    },
                ],
            },
        },
        // Vue compiler macros are available only inside single-file components.
        {
            files: ["**/*.vue"],
            globals: {
                defineEmits: "readonly",
                defineExpose: "readonly",
                defineModel: "readonly",
                defineOptions: "readonly",
                defineProps: "readonly",
                defineSlots: "readonly",
                withDefaults: "readonly",
            },
        },
        // Override for TypeScript
        {
            files: ["**/*.ts"],
            extends: ["plugin:@typescript-eslint/recommended"],
            rules: {
                "jsdoc/require-returns-type": "off",
                "jsdoc/require-param-type": "off",
                "@typescript-eslint/no-explicit-any": "off",
                "prefer-const": "off",
            },
        },
    ],
};
