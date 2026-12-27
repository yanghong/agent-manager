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

import { identity } from './identity';
import { providers } from './providers';
import { notifications } from './notifications';
import { catalog } from './catalog';
import { lifecycle } from './lifecycle';
import { operations } from './operations';
import { shell } from './shell';

export type ConsoleLocale = 'zh-CN' | 'en-US';
const preference = 'wso2.agent-manager.console.locale';
const chinese = {
  ...notifications,
  ...identity,
  ...providers,
  ...operations,
  ...catalog,
  ...lifecycle,
  ...shell,
};
type Values = Record<string, string | number | boolean | null | undefined>;

function readLocale(): ConsoleLocale {
  if (typeof window === 'undefined') return 'en-US';
  // A previous write may have failed even when reads still work.
  const override = new URLSearchParams(window.location.search).get('uiLocale');
  if (override === 'zh-CN' || override === 'en-US') return override;
  try {
    const saved = window.localStorage.getItem(preference);
    if (saved === 'en-US' || saved === 'zh-CN') return saved;
  } catch {
    // Storage may be disabled in a private browsing context.
  }
  return 'zh-CN';
}

const locale = readLocale();

export function getConsoleLocale(): ConsoleLocale {
  return locale;
}

// Reinitialise module-level menu and form definitions on the current route.
export function setConsoleLocale(next: ConsoleLocale) {
  if (next === locale) return;
  const url = new URL(window.location.href);
  try {
    window.localStorage.setItem(preference, next);
    if (url.searchParams.has('uiLocale')) url.searchParams.delete('uiLocale');
  } catch {
    url.searchParams.set('uiLocale', next);
  }
  // Replacing an unchanged URL with a fragment only scrolls to the anchor.
  if (url.href === window.location.href) window.location.reload();
  else window.location.replace(url.href);
}

/** Translate authored UI strings only. Interpolation never translates payloads. */
export function t(source: string, values?: Values): string {
  const template =
    locale === 'zh-CN' && Object.prototype.hasOwnProperty.call(chinese, source)
      ? chinese[source]
      : source;
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key] ?? '') : match,
  );
}
