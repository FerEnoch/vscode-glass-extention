# Publishing vscode-glass

## Prerequisites

```bash
npm install -g @vscode/vsce
```

## Package

```bash
npm run compile
vsce package
# Produces: vscode-glass-0.1.0.vsix
```

## Install locally (test before publishing)

```bash
code --install-extension vscode-glass-0.1.0.vsix
```

## Publish to VS Code Marketplace

1. Create a publisher account at https://marketplace.visualstudio.com/manage
2. Get a Personal Access Token (PAT) from Azure DevOps
3. Login: `vsce login <publisher-name>`
4. Publish: `vsce publish`

## Notes

- Ensure `icon.png` (128×128) is present before packaging
- Update `publisher` field in `package.json` with your actual publisher ID
- Update `repository.url`, `homepage`, `bugs.url` with the real repo URL
