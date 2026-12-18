import { useEffect, useState } from 'react';
import {
  analyzeDumpAll,
  analyzeDumpOne,
  approveDumpProposals,
  discardDumpProposal,
  runHealthCheck,
  testOllamaConnection,
  undoLastDumpMove,
  updateBookmarkUrl,
} from '@/services/bridge';
import {
  DEFAULT_DUMP_ANALYSIS_PROGRESS,
  DEFAULT_OLLAMA_STATE,
  getDumpAnalysisProgress,
  getDumpProposals,
  getOllamaState,
  getUndoSnapshot,
  onDumpAnalysisProgressChanged,
  onDumpProposalsChanged,
  onOllamaStateChanged,
  onUndoSnapshotChanged,
} from '@/services/storage';
import type {
  DumpAnalysisProgress,
  DumpProposal,
  OllamaRuntimeState,
  UndoSnapshot,
} from '@/types';

export function useDump() {
  const [ollamaState, setOllamaState] = useState<OllamaRuntimeState>(DEFAULT_OLLAMA_STATE);
  const [proposals, setProposals] = useState<DumpProposal[]>([]);
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshot | null>(null);
  const [analysisProgress, setAnalysisProgress] = useState<DumpAnalysisProgress>(
    DEFAULT_DUMP_ANALYSIS_PROGRESS,
  );

  useEffect(() => {
    let active = true;

    Promise.all([
      getOllamaState(),
      getDumpProposals(),
      getUndoSnapshot(),
      getDumpAnalysisProgress(),
    ])
      .then(([s, p, u, prog]) => {
        if (!active) return;
        setOllamaState(s);
        setProposals(p);
        setUndoSnapshot(u);
        setAnalysisProgress(prog);
      })
      .catch(() => {});

    const unsubState = onOllamaStateChanged((next) => {
      if (active) setOllamaState(next);
    });
    const unsubProposals = onDumpProposalsChanged((next) => {
      if (active) setProposals(next);
    });
    const unsubUndo = onUndoSnapshotChanged((next) => {
      if (active) setUndoSnapshot(next);
    });
    const unsubProgress = onDumpAnalysisProgressChanged((next) => {
      if (active) setAnalysisProgress(next);
    });

    return () => {
      active = false;
      unsubState();
      unsubProposals();
      unsubUndo();
      unsubProgress();
    };
  }, []);

  return {
    ollamaState,
    proposals,
    undoSnapshot,
    analysisProgress,
    testConnection: testOllamaConnection,
    analyzeAll: analyzeDumpAll,
    analyzeOne: analyzeDumpOne,
    approveProposals: approveDumpProposals,
    discardProposal: discardDumpProposal,
    undoLastMove: undoLastDumpMove,
    runHealthCheck,
    updateBookmarkUrl,
  };
}
