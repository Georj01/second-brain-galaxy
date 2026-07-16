# ⚡ Coding Template

A high-performance, minimalist, and radical-efficiency architecture for general coding projects powered by autonomous AI agents. This template enforces zero-trust security, structural purity, and automated documentation as first-class citizens.

---

## 🚀 Quick Onboarding Checklist (Start Here)

When cloning this repository to bootstrap a new project, execute these steps immediately in order:

- [ ] **1. Rename the Repository**: Update your local git remote, repository name, and references.
- [ ] **2. Initialize Environment**: Ensure a clean environment and configure your `.gitignore` rules if custom directories are added.
- [ ] **3. Define the Product Logic**: Fill in [docs/prd.md](docs/prd.md) with your target product logic, features, and precise scope.
- [ ] **4. Lock the Technical Stack**: Specify your exact, non-negotiable tech stack and versions in [ai/stack.md](ai/stack.md).
- [ ] **5. Establish Design Guidelines**: Customize system-wide patterns and structures inside [ai/architecture.md](ai/architecture.md).
- [ ] **6. Run the Agents**: Trigger agent routines to build, scan, optimize, and document the codebase.

---

## 📂 Repository Structure

```
├── .antigravity/
│   ├── agents/          # Custom AI agent JSON profile definitions
│   └── prompts/         # System prompts & mindsets for each agent
├── ai/
│   ├── architecture.md  # Tech stack design patterns and folder structures
│   ├── conventions.md   # System-wide coding conventions and workflow rules
│   └── stack.md         # Locked versions of languages and frameworks
├── docs/
│   ├── architecture_standards.md   # Architectural standards for Chief Architect
│   ├── optimization_and_structure.md # Mathematical optimization & directory standards
│   ├── prd.md           # Product Requirement Document for features/logic
│   └── security_policies.md        # Zero-trust security guidelines
├── agent.md             # Developer Agent system instructions & context router
└── README.md            # You are here
```

---

## 🤖 The Autonomous Agent Network

This project is governed by a crew of four specialized agents designed to keep code clean, secure, fast, and documented.

### 1. 🏛️ Architect Overseer (`architect_overseer.json`)
* **Role**: Chief Architect Orchestrator & Gatekeeper (PhD)
* **Mindset**: Zero-tolerance for "duct-tape" programming. Reviewer of other agents and human code.
* **Hook**: Intercepts code during `pre-push` to ensure perfect structural integrity and CS principles.

### 2. 🛡️ Elliot Auditor (`elliot_auditor.json`)
* **Role**: Zero-Trust Security Auditor & Red Team Analyst
* **Mindset**: Treats the project like a cyber-security auditor would.
* **Hook**: Runs during `pre-commit` to prevent secret leaks, dependencies with severe CVEs, or security vulnerabilities.

### 3. 🧮 Math Savant (`math_savant.json`)
* **Role**: PhD Mathematics, Algorithmic Optimizer & OCD Formatter
* **Mindset**: Demands extreme mathematical code compression, vectorized logic, and absolute alignment symmetry.
* **Hook**: Watches all directories and refactors code for peak algorithmic efficiency.

### 4. ✍️ Ghost Writer (`ghost_writer.json`)
* **Role**: Automated README & Documentation Specialist
* **Mindset**: Radically honest, concise, and hates technical debt or stale text.
* **Hook**: Auto-updates the root `README.md` and docs during `post-commit` by parsing diffs.

---

## 🛠️ Usage & Agent Workflow

1. **Context Routing**: AI developer agents reading this repo are strictly instructed via [agent.md](agent.md) to read and respect [docs/prd.md](docs/prd.md), [ai/stack.md](ai/stack.md), [ai/architecture.md](ai/architecture.md), and [ai/conventions.md](ai/conventions.md) before writing code.
2. **Commit Hooks**: Ensure the git hooks are linked to `.antigravity/agents` to trigger the pre-commit, post-commit, and pre-push cycles seamlessly.