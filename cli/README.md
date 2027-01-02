# Capacitor CLI

The Capacitor command-line interface (CLI) is a tool for creating and managing Capacitor applications. While it can be installed globally, it's recommended to install it locally in your project and execute through `npm` scripts.

## Installation

### Project Installation (Recommended)

Install the CLI locally in your project:

```bash
npm install @capacitor/cli --save-dev
```

### Global Installation

While not recommended for project use, you can install the CLI globally:

```bash
npm install -g @capacitor/cli
```

## Using Capacitor CLI

The CLI can be used through the `capacitor` or `cap` command. When installed locally, use it through your project's `npm` scripts or `npx`.

Common commands:

- `cap init`: Initialize a new Capacitor project
- `cap add`: Add a native platform (ios, android)
- `cap sync`: Sync your web code to your native projects

For detailed information, consult the [Getting Started guide](https://capacitorjs.com/docs/getting-started).

## Local Development

Clone the repository, then install dependencies and build the CLI from the repository root.

```bash
git clone https://github.com/ionic-team/capacitor.git
cd capacitor
npm install
npm run build -w cli
```

Run the following npm commands from the repository's `cli/` directory as needed.

- `npm run watch` rebuilds the CLI as you edit TypeScript files.
- `npm test` runs the CLI test suite.
- `npm link` creates global links for `capacitor` and `cap` so you can try the local build from your app's directory.

## Debugging

### Using VS Code Launch Configurations

[Build the CLI](#local-development) first. The launch configuration runs `cli/bin/capacitor` directly, so you can skip `npm link`.

1. Open the Capacitor repository root in VS Code to load `.vscode/launch.json`.
2. Set a breakpoint in a compiled JavaScript file under `cli/dist/`.
3. In **Run and Debug**, select the configuration that starts with `Debug CLI` and press **F5**.
4. When prompted, enter a CLI command such as `doctor` and the path to the app where you want to run it.

You can add more configurations by copying and modifying the existing ones in `.vscode/launch.json`.

## Contributing

Contributions are welcome! Please read our [Contributing Guide](https://github.com/ionic-team/capacitor/blob/main/CONTRIBUTING.md) for details.

### License

- [MIT](https://github.com/ionic-team/capacitor/blob/HEAD/LICENSE)
