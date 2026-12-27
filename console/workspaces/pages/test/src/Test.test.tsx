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

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TestComponent } from './Test.Component';

const state = vi.hoisted(() => ({
  status: 'active', subType: 'chat-api', loading: false, failed: false,
}));

vi.mock('react-router-dom', async (importOriginal) => ({
  ...await importOriginal<typeof import('react-router-dom')>(),
  useParams: () => ({ envId: 'dev', agentId: 'agent' }),
}));
vi.mock('@agent-management-platform/api-client', () => ({
  useGetAgent: () => ({ data: { agentType: { subType: state.subType } } }),
  useListAgentDeployments: () => ({ data: { dev: { status: state.status } } }),
  useGetAgentConfigurations: () => ({ isLoading: state.loading, isError: state.failed }),
}));
vi.mock('@agent-management-platform/shared-component', () => ({ EnvironmentSelector: () => null }));
vi.mock('./AgentTest/AgentChat', () => ({ AgentChat: () => <div>Chat</div> }));
vi.mock('./AgentTest/Swagger', () => ({ Swagger: () => <div>Swagger</div> }));

describe('TestComponent', () => {
  it.each([
    ['active', 'chat-api', 'Chat'],
    ['active', 'custom-api', 'Swagger'],
    ['suspended', 'chat-api', '智能体尚未部署'],
    ['inactive', 'custom-api', '智能体尚未部署'],
  ])('shows the correct view for %s %s', (status, subType, text) => {
    Object.assign(state, { status, subType, loading: false, failed: false });
    render(<TestComponent />);
    expect(screen.getByText('试用智能体')).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('does not open chat before the environment security configuration is available', () => {
    Object.assign(state, { status: 'active', subType: 'chat-api', loading: true, failed: false });
    const view = render(<TestComponent />);
    expect(screen.queryByText('Chat')).not.toBeInTheDocument();
    Object.assign(state, { loading: false, failed: true });
    view.rerender(<TestComponent />);
    expect(screen.queryByText('Chat')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('无法加载当前环境');
  });
});
