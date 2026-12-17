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
  DEFAULT_OLLAMA_STATE,
  getDumpProposals,
  getOllamaState,
  getUndoSnapshot,
  onDumpProposalsChanged,
  onOllamaStateChanged,
  onUndoSnapshotChanged,
} from '@/services/storage';
import type { DumpProposal, OllamaRuntimeState, UndoSnapshot } from '@/types';

export function useDump() {
  const [ollamaState, setOllamaState] = useState<OllamaRuntimeState>(DEFAULT_OLLAMA_STATE);
  const [proposals, setProposals] = useState<DumpProposal[]>([]);
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshot | null>(null);

  useEffect(() => {
    let active = true;

    Promise.all([getOllamaState(), getDumpProposals(), getUndoSnapshot()])
      .then(([s, p, u]) => {
        if (!active) return;
        setOllamaState(s);
        setProposals(p);
        setUndoSnapshot(u);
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

    return () => {
      active = false;
      unsubState();
      unsubProposals();
      unsubUndo();
    };
  }, []);

  return {
    ollamaState,
    proposals,
    undoSnapshot,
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
