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

import { t } from "@agent-management-platform/types";
import type { CapabilityKind } from "./mcpEndpoints";

export const capabilityLabels = {
  tool: { singular: t("Tool"), plural: t("Tools"), empty: t("No tools found.") },
  resource: {
    singular: t("Resource"),
    plural: t("Resources"),
    empty: t("No resources found."),
  },
  prompt: {
    singular: t("Prompt"),
    plural: t("Prompts"),
    empty: t("No prompts found."),
  },
} satisfies Record<CapabilityKind, { singular: string; plural: string; empty: string }>;
