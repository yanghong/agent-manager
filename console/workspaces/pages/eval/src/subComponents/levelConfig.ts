/**
 * Copyright (c) 2026, WSO2 LLC. (https://www.wso2.com).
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

import { t, type EvaluationLevel } from "@agent-management-platform/types";

export const LEVEL_CONFIG: Record<
  EvaluationLevel,
  { label: string; color: string; unit: string; allSkipped: string }
> = {
  trace: {
    label: t("Trace"),
    color: "#7c3aed",
    unit: t("traces"),
    allSkipped: t("All traces skipped"),
  },
  agent: {
    label: t("Agent"),
    color: "#3f8cff",
    unit: t("agent executions"),
    allSkipped: t("All agent executions skipped"),
  },
  llm: {
    label: t("LLM"),
    color: "#22c55e",
    unit: t("LLM invocations"),
    allSkipped: t("All LLM invocations skipped"),
  },
};

export const levelChipSx = (
  cfg: (typeof LEVEL_CONFIG)[EvaluationLevel],
  isDark = false,
) => ({
  backgroundColor: `${cfg.color}${isDark ? "40" : "18"}`,
  color: cfg.color,
  fontWeight: 600,
  fontSize: "0.65rem",
  height: 20,
  "& .MuiChip-label": { px: 0.75 },
});
