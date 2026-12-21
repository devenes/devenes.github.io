export type PerspectiveId = 'human' | 'engineer' | 'organizer' | 'yaml';

interface NodeDetail {
  id: string;
  podName: string;
  namespace: string;
  role: string;
  summary: string;
  stack: string;
  talkId: string;
  talkLabel: string;
}

const NODE_DETAILS: Record<string, NodeDetail> = {
  sandbox: {
    id: 'sandbox',
    podName: 'pod/ai-agent-sandbox',
    namespace: 'ai-runtime',
    role: 'Isolated Agent Execution',
    summary:
      'Running untrusted LLM tool calls inside hardened gVisor / Agent Sandbox pods on GKE without compromising cluster boundaries.',
    stack: 'GKE · gVisor · ADK · MCP',
    talkId: 'devfest-bursa-2026',
    talkLabel: 'Engineering the AI Runtime on GKE',
  },
  gateway: {
    id: 'gateway',
    podName: 'svc/inference-gateway',
    namespace: 'edge-routing',
    role: 'Model-Aware Traffic Routing',
    summary:
      'Queue-depth and KV-cache aware routing for LLM inference pools using Gateway API extensions on Kubernetes.',
    stack: 'GKE Inference Gateway · Envoy · vLLM',
    talkId: 'devfest-dubai-2026',
    talkLabel: 'GKE for AI at Scale (DevFest Dubai)',
  },
  platform: {
    id: 'platform',
    podName: 'sts/k8s-platform-ops',
    namespace: 'jumpcloud-core',
    role: 'Production Platform Engineering',
    summary:
      'Multi-cloud reliability, GitOps delivery, and zero-trust guardrails keeping production infrastructure fast and boring.',
    stack: 'Kubernetes · ArgoCD · Multi-Cloud · SRE',
    talkId: 'devfest-skopje-2026',
    talkLabel: 'Scalable MLOps on GKE (DevFest Skopje)',
  },
};

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

export function initControlPlaneHero(): void {
  const tablist = document.getElementById('perspective-tablist');
  const tabs = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-perspective-tab]')
  );
  const panels = Array.from(
    document.querySelectorAll<HTMLElement>('[data-perspective-panel]')
  );
  const statusEl = document.getElementById('perspective-live-status');

  const activatePerspective = (id: PerspectiveId, focusTab = false) => {
    const applySwitch = () => {
      tabs.forEach((tab) => {
        const isMatch = tab.dataset.perspectiveTab === id;
        tab.setAttribute('aria-selected', isMatch ? 'true' : 'false');
        tab.tabIndex = isMatch ? 0 : -1;
        if (isMatch && focusTab) {
          tab.focus();
        }
      });

      panels.forEach((panel) => {
        const isMatch = panel.dataset.perspectivePanel === id;
        panel.hidden = !isMatch;
      });

      document.body.dataset.perspective = id;
      if (statusEl) {
        statusEl.textContent = `Switched view to ${id} perspective`;
      }
    };

    const docWithVT = document as Document & {
      startViewTransition?: (cb: () => void) => unknown;
    };
    if (
      typeof docWithVT.startViewTransition === 'function' &&
      !prefersReducedMotion()
    ) {
      docWithVT.startViewTransition(applySwitch);
    } else {
      applySwitch();
    }
  };

  if (tablist && tabs.length > 0) {
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = (tab.dataset.perspectiveTab || 'human') as PerspectiveId;
        activatePerspective(target, false);
      });
    });

    tablist.addEventListener('keydown', (ev) => {
      const currentIdx = tabs.findIndex(
        (t) => t.getAttribute('aria-selected') === 'true'
      );
      if (currentIdx < 0) return;

      let nextIdx: number | null = null;
      if (ev.key === 'ArrowRight') {
        nextIdx = (currentIdx + 1) % tabs.length;
      } else if (ev.key === 'ArrowLeft') {
        nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
      } else if (ev.key === 'Home') {
        nextIdx = 0;
      } else if (ev.key === 'End') {
        nextIdx = tabs.length - 1;
      }

      if (nextIdx !== null) {
        ev.preventDefault();
        const target = (tabs[nextIdx]?.dataset.perspectiveTab ||
          'human') as PerspectiveId;
        activatePerspective(target, true);
      }
    });
  }

  // Interactive Engineer Topology Simulator
  const replicaSlider = document.getElementById(
    'cluster-replicas-slider'
  ) as HTMLInputElement | null;
  const replicaCountLabel = document.getElementById('cluster-replicas-value');
  const throughputLabel = document.getElementById('cluster-throughput-value');
  const podDotsContainer = document.getElementById('cluster-pod-dots');
  const chaosBtn = document.getElementById(
    'cluster-chaos-btn'
  ) as HTMLButtonElement | null;
  const motionToggleBtn = document.getElementById(
    'cluster-motion-toggle'
  ) as HTMLButtonElement | null;
  const eventLogEl = document.getElementById('cluster-event-log');
  const topologyCanvas = document.getElementById('cluster-topology-canvas');

  const nodeButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-cluster-node]')
  );
  const inspectorName = document.getElementById('node-inspector-name');
  const inspectorRole = document.getElementById('node-inspector-role');
  const inspectorSummary = document.getElementById('node-inspector-summary');
  const inspectorStack = document.getElementById('node-inspector-stack');
  const inspectorTalkBtn = document.getElementById('node-inspector-talk-btn');

  let replicas = 3;
  let degradedPodIndex: number | null = null;
  let healTimer: number | null = null;
  let flowPaused = prefersReducedMotion();

  const logLines: string[] = [
    '00:00  Normal   Ready       gke-inference-gateway   Routing 3 active replicas · p99 42ms',
    '00:01  Normal   Verified    speaker-network/ist     71 talks synced across 33 cities',
  ];

  const appendLog = (severity: 'Normal' | 'Warning', reason: string, msg: string) => {
    const now = new Date();
    const ts = `${String(now.getMinutes()).padStart(2, '0')}:${String(
      now.getSeconds()
    ).padStart(2, '0')}`;
    logLines.unshift(`${ts}  ${severity.padEnd(7)}  ${reason.padEnd(11)} ${msg}`);
    if (logLines.length > 3) logLines.length = 3;
    if (eventLogEl) {
      eventLogEl.textContent = logLines.join('\n');
    }
  };

  const renderPods = () => {
    if (replicaCountLabel) {
      replicaCountLabel.textContent = `${replicas} / ${replicas} Ready`;
    }
    if (throughputLabel) {
      const healthy = degradedPodIndex !== null ? Math.max(1, replicas - 1) : replicas;
      const rps = healthy * 420;
      const p99 = degradedPodIndex !== null ? 68 : Math.max(24, 54 - replicas * 5);
      throughputLabel.textContent = `${rps.toLocaleString('en-US')} req/s · p99 ${p99}ms`;
    }
    if (!podDotsContainer) return;

    podDotsContainer.innerHTML = '';
    for (let i = 0; i < replicas; i++) {
      const chip = document.createElement('span');
      const isDegraded = degradedPodIndex === i;
      chip.className = isDegraded
        ? 'inline-flex items-center gap-1.5 rounded px-2 py-0.5 font-mono text-[0.65rem] bg-[#7F1D1D]/60 text-[#FCA5A5] border border-[#EF4444]/40'
        : 'inline-flex items-center gap-1.5 rounded px-2 py-0.5 font-mono text-[0.65rem] bg-[#064E3B]/45 text-[#6EE7B7] border border-[#10B981]/30';
      const dot = document.createElement('span');
      dot.className = isDegraded
        ? 'w-1.5 h-1.5 rounded-full bg-[#F87171]'
        : 'w-1.5 h-1.5 rounded-full bg-[#34D399]';
      dot.setAttribute('aria-hidden', 'true');
      chip.appendChild(dot);
      chip.appendChild(
        document.createTextNode(
          isDegraded ? `pod-${i + 1} Terminating` : `pod-${i + 1} Running`
        )
      );
      podDotsContainer.appendChild(chip);
    }
  };

  const syncFlowMotion = () => {
    if (topologyCanvas) {
      topologyCanvas.dataset.flowPaused = flowPaused ? 'true' : 'false';
    }
    if (motionToggleBtn) {
      motionToggleBtn.textContent = flowPaused ? 'Resume flow' : 'Pause flow';
      motionToggleBtn.setAttribute(
        'aria-label',
        flowPaused ? 'Resume live traffic animation' : 'Pause live traffic animation'
      );
    }
  };

  const selectNode = (nodeId: string) => {
    const detail = NODE_DETAILS[nodeId];
    if (!detail) return;
    nodeButtons.forEach((btn) => {
      btn.setAttribute(
        'aria-pressed',
        btn.dataset.clusterNode === nodeId ? 'true' : 'false'
      );
    });
    if (inspectorName) inspectorName.textContent = `${detail.namespace}/${detail.podName}`;
    if (inspectorRole) inspectorRole.textContent = detail.role;
    if (inspectorSummary) inspectorSummary.textContent = detail.summary;
    if (inspectorStack) inspectorStack.textContent = detail.stack;
    if (inspectorTalkBtn) {
      inspectorTalkBtn.dataset.eventId = detail.talkId;
      inspectorTalkBtn.textContent = `Open talk: ${detail.talkLabel} →`;
    }
  };

  if (replicaSlider) {
    replicaSlider.addEventListener('input', () => {
      replicas = Math.max(1, Math.min(5, Number(replicaSlider.value) || 3));
      degradedPodIndex = null;
      renderPods();
      appendLog(
        'Normal',
        'Scaled',
        `deployment/ai-inference scaled to ${replicas} replicas`
      );
    });
  }

  if (chaosBtn) {
    chaosBtn.addEventListener('click', () => {
      if (healTimer !== null) {
        window.clearTimeout(healTimer);
        healTimer = null;
      }
      degradedPodIndex = replicas - 1;
      if (topologyCanvas) topologyCanvas.dataset.chaosActive = 'true';
      renderPods();
      appendLog(
        'Warning',
        'Evicted',
        `pod-${degradedPodIndex + 1} terminated · Gateway rerouting traffic`
      );

      healTimer = window.setTimeout(() => {
        degradedPodIndex = null;
        if (topologyCanvas) topologyCanvas.dataset.chaosActive = 'false';
        renderPods();
        appendLog(
          'Normal',
          'Reconciled',
          `ReplicaSet replaced pod · ${replicas}/${replicas} healthy`
        );
      }, 1800);
    });
  }

  if (motionToggleBtn) {
    motionToggleBtn.addEventListener('click', () => {
      flowPaused = !flowPaused;
      syncFlowMotion();
    });
  }

  nodeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.clusterNode || 'sandbox';
      selectNode(id);
      appendLog('Normal', 'Inspect', `Selected ${NODE_DETAILS[id]?.podName ?? id}`);
    });
  });

  if (eventLogEl) {
    eventLogEl.textContent = logLines.join('\n');
  }
  renderPods();
  syncFlowMotion();
  selectNode('sandbox');
}
