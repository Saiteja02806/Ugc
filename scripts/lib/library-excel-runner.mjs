import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const DEFAULT_LIBRARY_ROOT = "outputs/viral-library";
export const DEFAULT_WORKBOOK_PATH = path.join(
  DEFAULT_LIBRARY_ROOT,
  "library-master.xlsx",
);
export const DEFAULT_REVIEW_HTML_PATH = path.join(
  DEFAULT_LIBRARY_ROOT,
  "review.html",
);

const EXCEL_IO_SCRIPT = path.resolve("scripts/library_excel_io.py");

export function loadEnvFile(envFilePath = path.resolve(".env.local")) {
  if (!existsSync(envFilePath)) return;
  const content = readFileSync(envFilePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    if (!key || process.env[key] !== undefined) continue;
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

export function parseCliArgs(argv) {
  const result = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      result._.push(token);
      continue;
    }
    const stripped = token.slice(2);
    const eqIdx = stripped.indexOf("=");
    if (eqIdx > 0) {
      result[stripped.slice(0, eqIdx)] = stripped.slice(eqIdx + 1);
      continue;
    }
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      result[stripped] = next;
      i += 1;
    } else {
      result[stripped] = true;
    }
  }
  return result;
}

let cachedPythonExecutable = null;

function resolvePythonExecutable() {
  if (cachedPythonExecutable) return cachedPythonExecutable;
  const candidates =
    process.platform === "win32"
      ? [
          { cmd: "python", prefix: [] },
          { cmd: "py", prefix: ["-3"] },
          { cmd: "python3", prefix: [] },
        ]
      : [
          { cmd: "python3", prefix: [] },
          { cmd: "python", prefix: [] },
        ];

  for (const candidate of candidates) {
    const probe = spawnSync(
      candidate.cmd,
      [...candidate.prefix, "-c", "import openpyxl; print('ok')"],
      { encoding: "utf8", windowsHide: true },
    );
    if (probe.status === 0 && probe.stdout.trim() === "ok") {
      cachedPythonExecutable = candidate;
      return candidate;
    }
  }

  throw new Error(
    "Python with 'openpyxl' is required for Excel I/O. Install it with: pip install openpyxl",
  );
}

export function runExcelIo(command, workbookPath, stdinPayload) {
  const py = resolvePythonExecutable();
  const args = [
    ...py.prefix,
    EXCEL_IO_SCRIPT,
    command,
    "--workbook",
    path.resolve(workbookPath),
  ];

  const proc = spawnSync(py.cmd, args, {
    encoding: "utf8",
    input: stdinPayload !== undefined ? JSON.stringify(stdinPayload) : undefined,
    maxBuffer: 25 * 1024 * 1024,
    windowsHide: true,
  });

  if (proc.error) {
    throw proc.error;
  }

  if (proc.status !== 0) {
    let message = proc.stderr?.trim() || proc.stdout?.trim() || `Exit code ${proc.status}`;
    try {
      const parsed = JSON.parse(message);
      if (parsed?.error) message = parsed.error;
    } catch {
      // Keep raw error message
    }
    throw new Error(`Excel I/O (${command}) failed: ${message}`);
  }

  const output = (proc.stdout || "").trim();
  return output ? JSON.parse(output) : {};
}

export function toRepoRelativeOrAbsolute(filePath, repoRoot = process.cwd()) {
  const abs = path.resolve(filePath);
  const root = path.resolve(repoRoot);
  const rel = path.relative(root, abs);
  if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) {
    return rel.replaceAll("\\", "/");
  }
  return abs.replaceAll("\\", "/");
}
