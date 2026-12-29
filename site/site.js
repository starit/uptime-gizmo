(() => {
    const preview = document.querySelector(".preview");
    const image = preview.querySelector("img");
    const views = document.querySelectorAll(".switcher a");
    views.forEach((link) => {
        link.addEventListener("click", (event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                return;
            }
            event.preventDefault();
            views.forEach((view) => view.removeAttribute("aria-current"));
            link.setAttribute("aria-current", "true");
            preview.href = image.src = link.href;
            image.alt = link.textContent;
        });
    });

    const sections = document.querySelectorAll("article section");
    const links = document.querySelectorAll("aside a");
    const updateSection = () => {
        let current = "";
        for (const section of sections) {
            if (section.getBoundingClientRect().top <= window.innerHeight * 0.35) {
                current = section.id;
            }
        }
        if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1) {
            current = "help";
        }
        links.forEach((link) => {
            if (link.hash === "#" + current) {
                link.setAttribute("aria-current", "location");
            } else {
                link.removeAttribute("aria-current");
            }
        });
    };
    window.addEventListener("scroll", updateSection, { passive: true });
    updateSection();

    const options = document.querySelector(".skill-options");
    const client = document.getElementById("client");
    const skill = document.getElementById("skill");
    const install = document.getElementById("install-skill");
    const example = document.getElementById("skill-prompt");
    const statusExample = example.textContent;
    const template = install.textContent;
    const updateSkill = () => {
        install.textContent = template.replace(".agents", client.value).replace("uptime-gizmo-status", "uptime-gizmo-" + skill.value);
        example.textContent = skill.value === "sync" ? example.dataset.sync : statusExample;
    };
    options.hidden = false;
    options.addEventListener("change", updateSkill);
    updateSkill();

    const resetMs = 1600;

    document.querySelectorAll(".copy[data-copy]").forEach((btn) => {
        const idle = btn.textContent.trim();

        btn.addEventListener("click", async () => {
            const src = document.getElementById(btn.getAttribute("data-copy"));
            if (!src) {
                return;
            }

            const text = src.textContent.trim();

            let copied = true;
            try {
                await navigator.clipboard.writeText(text);
            } catch {
                const ta = document.createElement("textarea");
                ta.value = text;
                ta.setAttribute("readonly", "");
                ta.style.position = "fixed";
                ta.style.left = "-9999px";
                document.body.appendChild(ta);
                ta.select();
                try {
                    copied = document.execCommand("copy");
                } catch {
                    copied = false;
                } finally {
                    ta.remove();
                    btn.focus({ preventScroll: true });
                }
            }

            btn.textContent = copied ? btn.dataset.copied : btn.dataset.error;
            btn.classList.toggle("is-copied", copied);
            window.setTimeout(() => {
                btn.textContent = idle;
                btn.classList.remove("is-copied");
            }, resetMs);
        });
    });
})();
