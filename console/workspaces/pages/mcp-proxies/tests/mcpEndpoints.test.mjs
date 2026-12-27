/**
 * Copyright (c) 2026, WSO2 LLC. (https://www.wso2.com).
 *
 * WSO2 LLC. licenses this file to you under the Apache License,
 * Version 2.0 (the "License"); you may not use this file except
 * in compliance with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

for (const locale of ["zh-CN", "en-US"]) {
  test(`${locale}: localized MCP labels leave policy fields intact`, async (context) => {
    // Each language gets a fresh module graph, just like reloading the console.
    const server = await createServer({
      configFile: false,
      server: { middlewareMode: true, hmr: false, watch: null },
      optimizeDeps: { noDiscovery: true },
      resolve: {
        alias: {
          "@agent-management-platform/types": fileURLToPath(
            new URL("../../../libs/types/src/i18n/index.ts", import.meta.url),
          ),
        },
      },
    });
    context.after(() => server.close());
    const original = Object.getOwnPropertyDescriptor(globalThis, "window");
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        location: { search: "" },
        localStorage: { getItem: () => locale },
      },
    });
    context.after(() => {
      if (original) Object.defineProperty(globalThis, "window", original);
      else Reflect.deleteProperty(globalThis, "window");
    });

    const { capabilityLabels } = await server.ssrLoadModule(
      "/src/subComponents/capabilityLabels.ts",
    );
    const { parseExistingAclPolicy, buildAclPolicyParams, endpointToDraft, draftToEndpoint } =
      await server.ssrLoadModule("/src/subComponents/mcpEndpoints.ts");
    assert.equal(capabilityLabels.prompt.plural, locale === "zh-CN" ? "提示词" : "Prompts");
    assert.equal(capabilityLabels.tool.empty, locale === "zh-CN" ? "未找到工具。" : "No tools found.");

    const acl = {
      name: "mcp-acl-list",
      version: "1.0",
      params: { prompts: { mode: "deny", exceptions: ["Search"] } },
    };
    const rewrite = {
      name: "mcp-rewrite",
      version: "1.0",
      params: { prompts: [{ name: "公开查询", target: "Search" }] },
    };
    await context.test("read prompt exceptions and write all three API sections", () => {
      const parsed = parseExistingAclPolicy(acl);
      assert.deepEqual(parsed, { mode: "deny", exceptionKeys: ["prompt::Search"] });
      const params = buildAclPolicyParams(
        parsed.mode,
        [...parsed.exceptionKeys, "tool::Build", "resource::file:///数据"],
        { tool: true, resource: true, prompt: true },
      );
      assert.deepEqual(params, {
        tools: { mode: "deny", exceptions: ["Build"] },
        resources: { mode: "deny", exceptions: ["file:///数据"] },
        prompts: { mode: "deny", exceptions: ["Search"] },
      });
    });

    await context.test("rename without dropping prompt-only ACL or rewrite policies", () => {
      const endpoint = {
        id: "backend",
        name: "Original",
        environments: [{ environmentUuid: "env-1" }],
        upstream: { main: { url: "https://example.org/mcp" } },
        capabilities: { prompts: [{ name: "Search" }] },
        policies: [acl, rewrite],
      };
      const expected = structuredClone(endpoint.policies);
      const draft = endpointToDraft(endpoint);
      draft.name = "更新名称";
      const saved = draftToEndpoint(draft, 0, endpoint);
      assert.equal(saved.name, "更新名称");
      assert.equal(saved.id, "backend");
      assert.deepEqual(saved.policies, expected);
      assert.deepEqual(saved.capabilities.prompts, [{ name: "Search" }]);

      // A genuinely removed capability must still prune its policies.
      draft.fetchedInfo.prompts = [];
      assert.equal(draftToEndpoint(draft, 0, endpoint).policies, undefined);
    });
  });
}
