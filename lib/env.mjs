import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ENV_PATH = path.resolve(__dirname, '..', '.env');

/**
 * Parsea el contenido de un archivo .env de forma minimalista sin dependencias externas.
 * Soporta comentarios (#), prefijo `export `, comillas simples/dobles y saltos CRLF/LF.
 */
export function parseEnv(source) {
  if (typeof source !== 'string' || source.length === 0) {
    return {};
  }

  const cleaned = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const result = {};
  const lines = cleaned.split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const line = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }

    const key = line.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue;
    }

    let rawValue = line.slice(eqIndex + 1).trim();

    if (rawValue.length >= 2 && rawValue.startsWith('"') && rawValue.endsWith('"')) {
      rawValue = rawValue
        .slice(1, -1)
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '\r')
        .replace(/\\t/g, '\t')
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\');
    } else if (rawValue.length >= 2 && rawValue.startsWith("'") && rawValue.endsWith("'")) {
      rawValue = rawValue.slice(1, -1);
    } else {
      // Quitar comentarios en línea precedidos de espacio/tab en valores sin comillas
      const commentIdx = rawValue.search(/\s+#/);
      if (commentIdx !== -1) {
        rawValue = rawValue.slice(0, commentIdx).trim();
      }
    }

    result[key] = rawValue;
  }

  return result;
}

/**
 * Carga variables desde un archivo .env local hacia `target` (por defecto `process.env`)
 * sin sobrescribir variables ya presentes salvo que `override: true`.
 */
export function loadEnv({
  envPath = DEFAULT_ENV_PATH,
  override = false,
  target = process.env,
} = {}) {
  const resolvedPath = path.resolve(envPath);
  if (!fs.existsSync(resolvedPath)) {
    return { loaded: false, path: resolvedPath, parsed: {} };
  }

  const content = fs.readFileSync(resolvedPath, 'utf8');
  const parsed = parseEnv(content);

  for (const [key, value] of Object.entries(parsed)) {
    if (override || target[key] === undefined || target[key] === '') {
      target[key] = value;
    }
  }

  return { loaded: true, path: resolvedPath, parsed };
}

/**
 * Verifica que todas las variables requeridas estén presentes y no vacías.
 */
export function requireEnv(keys, env = process.env) {
  const missing = [];
  const values = {};

  for (const key of keys) {
    const value = typeof env[key] === 'string' ? env[key].trim() : '';
    if (!value) {
      missing.push(key);
    } else {
      values[key] = value;
    }
  }

  if (missing.length > 0) {
    throw new Error(
      `Faltan variables de entorno requeridas: ${missing.join(', ')}. Revisa tu archivo .env (puedes usar .env.example como plantilla).`
    );
  }

  return values;
}

/**
 * Normaliza un ID de página o base de datos de Notion (UUID con o sin guiones, o URL completa)
 * al formato UUID canónico con guiones (8-4-4-4-12 en minúsculas).
 * Devuelve null si el formato no es válido.
 */
export function normalizeNotionId(raw) {
  if (typeof raw !== 'string') {
    return null;
  }

  const input = raw.trim();
  if (!input) {
    return null;
  }

  // Caso 1: UUID con guiones
  const uuidMatch = input.match(
    /^([0-9a-fA-F]{8})-([0-9a-fA-F]{4})-([0-9a-fA-F]{4})-([0-9a-fA-F]{4})-([0-9a-fA-F]{12})$/
  );
  if (uuidMatch) {
    return uuidMatch.slice(1).join('-').toLowerCase();
  }

  // Caso 2: 32 caracteres hexadecimales compactos
  const compactMatch = input.match(/^([0-9a-fA-F]{32})$/);
  if (compactMatch) {
    const hex = compactMatch[1].toLowerCase();
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  // Caso 3: URL de Notion (UUID con guiones o bloque final de 32 hex tras '/' o '-')
  try {
    const parsed = new URL(input);
    const uuidInPath = parsed.pathname.match(
      /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g
    );
    if (uuidInPath && uuidInPath.length > 0) {
      return uuidInPath[uuidInPath.length - 1].toLowerCase();
    }

    const segmentMatches = [...parsed.pathname.matchAll(/(?:^|[/-])([0-9a-fA-F]{32})(?=\/|$)/g)];
    if (segmentMatches.length > 0) {
      const hex = segmentMatches[segmentMatches.length - 1][1].toLowerCase();
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  } catch {
    // No era una URL válida
  }

  return null;
}

/**
 * Valida formato básico del token de integración interna de Notion.
 */
export function isValidNotionApiKey(value) {
  if (typeof value !== 'string') {
    return false;
  }
  const trimmed = value.trim();
  if (trimmed.length < 20 || /\s/.test(trimmed)) {
    return false;
  }
  return trimmed.startsWith('ntn_') || trimmed.startsWith('secret_');
}
