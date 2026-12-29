// Single source of design tokens. Generates Dart for the app and CSS for the dashboards.
import { readFileSync, writeFileSync } from 'node:fs';
const here = new URL('./', import.meta.url);
const t = JSON.parse(readFileSync(new URL('tokens.json', here), 'utf8'));
const kebab = (s) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
const cls = (name, rows) => `abstract final class ${name} {\n${rows.join('\n')}\n}\n`;
const nums = (o, type = 'double') => Object.entries(o).map(([k, v]) => `  static const ${type} ${k} = ${v};`);
writeFileSync(new URL('../../apps/customer/lib/theme/tokens.dart', here), [
  '// Generated from packages/tokens/tokens.json. Run "npm run tokens" to update.',
  "import 'package:flutter/painting.dart';\n",
  cls('C', Object.entries(t.color).map(([k, v]) => `  static const ${k} = Color(0xFF${v.slice(1)});`)),
  cls('Space', nums(t.space)), cls('Radii', nums(t.radius)), cls('Sizes', nums(t.size)), cls('FontSizes', nums(t.font)),
  cls('Motion', Object.entries(t.motion).map(([k, v]) => `  static const ${k} = Duration(milliseconds: ${v});`)),
].join('\n'));
const css = Object.entries(t).flatMap(([g, o]) => Object.entries(o).map(([k, v]) =>
  `  --${g}-${kebab(k)}: ${g === 'color' ? v : g === 'motion' ? v + 'ms' : g === 'font' ? v / 16 + 'rem' : v + 'px'};`));
writeFileSync(new URL('../web-ui/src/tokens.css', here), `/* Generated from packages/tokens/tokens.json. */\n:root {\n${css.join('\n')}\n}\n`);
