import { useCallback, useEffect, useRef, useState } from 'react';
import type { GrammarCategoryId, ThemeMode } from '../types/game';
import type { MultiplayerStanding, RoomRacerSnapshot, RoomState } from '../types/multiplayer';

interface PlayerIdentity {
  name: string;
  avatar: string;
  vehicleId: string;
}

export interface RaceTickPayload {
  timeRemainingMs: number;
  players: Array<Pick<RoomRacerSnapshot, 'id' | 'distance' | 'speed' | 'wpm' | 'accuracy' | 'finished' | 'finishTime'>>;
  aiBots: Array<Pick<RoomRacerSnapshot, 'id' | 'distance' | 'speed' | 'wpm' | 'finished' | 'finishTime'>>;
}

export interface MultiplayerFinishedPayload {
  reason: string;
  standings: MultiplayerStanding[];
  room: RoomState;
}

function getWsUrl(): string {
  const custom = import.meta.env.VITE_WS_URL as string | undefined;
  if (custom) return custom;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export function useMultiplayerRoom() {
  const wsRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [clientId, setClientId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [raceWords, setRaceWords] = useState<string[]>([]);
  const [raceSeq, setRaceSeq] = useState(0);
  const [raceTick, setRaceTick] = useState<RaceTickPayload | null>(null);
  const [finishedResult, setFinishedResult] = useState<MultiplayerFinishedPayload | null>(null);

  const connect = useCallback(() => {
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const socket = new WebSocket(getWsUrl());
    wsRef.current = socket;

    socket.onopen = () => {
      setConnected(true);
      setError(null);
    };

    socket.onclose = () => {
      setConnected(false);
      wsRef.current = null;
    };

    socket.onerror = () => {
      setConnected(false);
      setError('Unable to reach multiplayer server. Make sure the server is running.');
    };

    socket.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }

      switch (msg.type) {
        case 'session:init':
          setClientId(String(msg.clientId || ''));
          break;
        case 'room:joined':
          setClientId(String(msg.clientId || ''));
          setRoom(msg.room as RoomState);
          setError(null);
          setNotice(null);
          setFinishedResult(null);
          break;
        case 'room:state':
          setRoom(msg.room as RoomState);
          setError(null);
          if ((msg.room as RoomState)?.status === 'waiting') {
            setFinishedResult(null);
            setRaceTick(null);
          }
          break;
        case 'room:error':
          setError(String(msg.message || 'Room error'));
          break;
        case 'room:opponent_left':
          setNotice(String(msg.message || 'Opponent left the room.'));
          setFinishedResult(null);
          setRaceTick(null);
          break;
        case 'race:countdown':
          setRaceSeq((s) => s + 1);
          setRaceWords((msg.words as string[]) || []);
          setRoom(msg.room as RoomState);
          setFinishedResult(null);
          setRaceTick(null);
          setNotice(null);
          break;
        case 'race:started':
          setRoom(msg.room as RoomState);
          break;
        case 'race:tick':
          setRaceTick({
            timeRemainingMs: Number(msg.timeRemainingMs || 0),
            players: (msg.players as RaceTickPayload['players']) || [],
            aiBots: (msg.aiBots as RaceTickPayload['aiBots']) || [],
          });
          break;
        case 'race:finished':
          setFinishedResult({
            reason: String(msg.reason || 'completed'),
            standings: (msg.standings as MultiplayerStanding[]) || [],
            room: msg.room as RoomState,
          });
          setRoom(msg.room as RoomState);
          break;
        default:
          break;
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  const send = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError('Connecting to server... please try again in a second.');
      connect();
      return false;
    }
    ws.send(JSON.stringify(payload));
    return true;
  }, [connect]);

  const createRoom = useCallback(
    (
      player: PlayerIdentity,
      opts: {
        durationSeconds: number;
        includeAI: boolean;
        themeMode: ThemeMode;
        grammarCategory?: GrammarCategoryId;
      },
    ) => {
      setError(null);
      return send({ type: 'room:create', player, ...opts });
    },
    [send],
  );

  const joinRoom = useCallback(
    (code: string, player: PlayerIdentity) => {
      setError(null);
      return send({ type: 'room:join', code, player });
    },
    [send],
  );

  const updateSettings = useCallback(
    (opts: {
      durationSeconds?: number;
      includeAI?: boolean;
      themeMode?: ThemeMode;
      grammarCategory?: GrammarCategoryId;
    }) => {
      return send({ type: 'room:update_settings', ...opts });
    },
    [send],
  );

  const updatePlayer = useCallback(
    (opts: { vehicleId?: string; name?: string; avatar?: string; ready?: boolean }) => {
      return send({ type: 'room:update_player', ...opts });
    },
    [send],
  );

  const startRace = useCallback(() => {
    setError(null);
    return send({ type: 'room:start' });
  }, [send]);

  const sendProgress = useCallback(
    (progress: {
      distance: number;
      speed: number;
      wpm: number;
      accuracy: number;
      correctWords?: number;
      wrongWords?: number;
    }) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({ type: 'race:progress', ...progress }));
    },
    [],
  );

  const rematch = useCallback(() => {
    setFinishedResult(null);
    setRaceTick(null);
    return send({ type: 'room:rematch' });
  }, [send]);

  const leaveRoom = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'room:leave' }));
    }
    setRoom(null);
    setFinishedResult(null);
    setRaceTick(null);
    setError(null);
    setNotice(null);
  }, []);

  return {
    connected,
    clientId,
    room,
    error,
    notice,
    raceWords,
    raceSeq,
    raceTick,
    finishedResult,
    connect,
    createRoom,
    joinRoom,
    updateSettings,
    updatePlayer,
    startRace,
    sendProgress,
    rematch,
    leaveRoom,
    clearError: () => setError(null),
  };
}
