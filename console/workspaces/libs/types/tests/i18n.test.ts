/**
 * Copyright (c) 2025, WSO2 LLC. (https://www.wso2.com).
 *
 * WSO2 LLC. licenses this file to you under the Apache License,
 * Version 2.0 (the "License"); you may not use this file except
 * in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readdirSync } from 'node:fs';

const url = 'https://example.org/deployment?selectedBuild=v2#details';
const preference = 'wso2.agent-manager.console.locale';
let serial = 0;

async function browser(
  saved?: string,
  blocked = false,
  href = url,
  switchTo?: string,
  readOnly = false,
) {
  const entries = new Map([[preference, saved]]);
  const location = {
    href,
    search: new URL(href).search,
    reloads: 0,
    reload() {
      this.reloads++;
    },
    replace(next: string) {
      this.href = next;
    },
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      location,
      get localStorage() {
        if (blocked) throw new Error('Storage blocked');
        return {
          getItem: entries.get.bind(entries),
          setItem(key: string, value: string) {
            if (readOnly) throw new Error('Storage quota exceeded');
            entries.set(key, value);
          },
        };
      },
    },
  });
  try {
    const module = await import(`../src/i18n/index.ts?case=${++serial}`);
    if (switchTo) module.setConsoleLocale(switchTo);
    return { ...module, location, entries };
  } finally {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}

test('Chinese is the default and unknown keys, identifiers and replacement tokens survive', async () => {
  const { getConsoleLocale, t } = await browser('invalid');
  assert.equal(getConsoleLocale(), 'zh-CN');
  assert.equal(t('Build'), '构建');
  assert.equal(
    t('Deployed · {suffix}', { suffix: 'Agent-$&-{id}' }),
    '已部署 · Agent-$&-{id}',
  );
  assert.equal(t('unknown {key}', {}), 'unknown {key}');
  assert.equal(t('constructor'), 'constructor');
  assert.equal(t('__proto__'), '__proto__');
});

test('saved English preserves source and interpolates once', async () => {
  const { getConsoleLocale, t } = await browser('en-US');
  assert.equal(getConsoleLocale(), 'en-US');
  assert.equal(t('Build'), 'Build');
  assert.equal(t('Deployed · {suffix}', { suffix: '测试' }), 'Deployed · 测试');
});

test('all dictionaries are disjoint and preserve interpolation placeholders', async () => {
  const seen = new Set<string>();
  const slots = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const file of readdirSync(new URL('../src/i18n/', import.meta.url))) {
    if (file === 'index.ts' || !file.endsWith('.ts')) continue;
    const dict = (await import(`../src/i18n/${file}`))[file.slice(0, -3)];
    for (const [source, translated] of Object.entries<string>(dict)) {
      assert.ok(!seen.has(source), source);
      seen.add(source);
      assert.ok(translated.trim(), source);
      assert.deepEqual(slots(translated), slots(source), source);
    }
  }
  assert.ok(seen.has('Build'));
});

test('switching saves the choice while keeping the route, query and hash', async () => {
  const { entries, location } = await browser(undefined, false, url, 'en-US');
  assert.equal(entries.get(preference), 'en-US');
  assert.equal(location.href, url);
  assert.equal(location.reloads, 1);
});

test('blocked storage falls back to the URL in both directions', async () => {
  const first = await browser(undefined, true, url, 'en-US');
  assert.equal(first.location.href, url.replace('#', '&uiLocale=en-US#'));
  const second = await browser(undefined, true, first.location.href, 'zh-CN');
  assert.equal(second.getConsoleLocale(), 'en-US');
  assert.equal(
    (await browser(undefined, true, second.location.href)).getConsoleLocale(),
    'zh-CN',
  );
});

test('a URL fallback takes precedence over a stale readable preference after a write error', async () => {
  const first = await browser('zh-CN', false, url, 'en-US', true);
  const second = await browser('zh-CN', false, first.location.href);
  assert.equal(second.getConsoleLocale(), 'en-US');
});
