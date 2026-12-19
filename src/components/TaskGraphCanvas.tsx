import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Edit3,
  GitBranch,
  Move,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { ScheduleResult, ScheduledTask } from '../types';
import { formatShortDate } from '../utils/dates';

interface TaskGraphCanvasProps {
  schedule: ScheduleResult;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string | null) => void;
  onEditTask: (taskId: string) => void;
  onToggleComplete: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  rippledSlips: Record<string, number>;
  activeRippleEdgeKeys: Set<string>;
}

interface PositionedNode {
  st: ScheduledTask;
  x: number;
  y: number;
  w: number;
  h: number;
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

export const TaskGraphCanvas: React.FC<TaskGraphCanvasProps> = ({
  schedule,
  selectedTaskId,
  onSelectTask,
  onEditTask,
  onToggleComplete,
  onDeleteTask,
  rippledSlips,
  activeRippleEdgeKeys,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(360);
  const [dragOffsets, setDragOffsets] = useState<Record<string, { dx: number; dy: number }>>({});
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const dragStateRef = useRef<{
    taskId: string;
    startClientX: number;
    startClientY: number;
    initialDx: number;
    initialDy: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 120) setContainerWidth(w);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Reset inline delete confirmation when changing selection
  useEffect(() => {
    setDeleteConfirmId(null);
  }, [selectedTaskId]);

  const isCompact = containerWidth < 540;
  const viewWidth = isCompact ? Math.max(316, Math.min(containerWidth, 480)) : Math.min(Math.max(containerWidth, 620), 860);
  const maxPerRow = isCompact ? 2 : 3;

  const layout = useMemo(() => {
    if (!schedule.ok || schedule.tasks.length === 0) {
      return { nodes: [] as PositionedNode[], totalHeight: 200 };
    }

    const padX = isCompact ? 10 : 20;
    const padY = 18;
    const gapX = isCompact ? 12 : 22;
    const rowGap = isCompact ? 38 : 44;
    const nodeH = isCompact ? 86 : 84;
    const usableW = viewWidth - padX * 2;
    const nodeW = Math.floor((usableW - gapX * (maxPerRow - 1)) / maxPerRow);

    // Group tasks by depth layer
    const layers = new Map<number, ScheduledTask[]>();
    for (const st of schedule.tasks) {
      const arr = layers.get(st.depth) ?? [];
      arr.push(st);
      layers.set(st.depth, arr);
    }

    const sortedDepths = Array.from(layers.keys()).sort((a, b) => a - b);
    const nodes: PositionedNode[] = [];
    let currentY = padY;

    for (const depth of sortedDepths) {
      const group = (layers.get(depth) ?? []).slice().sort((a, b) => {
        // Put critical path items slightly closer to center/front for clean spines
        if (a.isOnCriticalPath !== b.isOnCriticalPath) {
          return a.isOnCriticalPath ? -1 : 1;
        }
        return a.effectiveDeadline.localeCompare(b.effectiveDeadline);
      });

      // Split into sub-rows of maxPerRow for narrow screens
      for (let i = 0; i < group.length; i += maxPerRow) {
        const chunk = group.slice(i, i + maxPerRow);
        const rowW = chunk.length * nodeW + (chunk.length - 1) * gapX;
        const startX = Math.floor((viewWidth - rowW) / 2);

        chunk.forEach((st, idx) => {
          const offset = dragOffsets[st.task.id] ?? { dx: 0, dy: 0 };
          const x = Math.max(4, Math.min(viewWidth - nodeW - 4, startX + idx * (nodeW + gapX) + offset.dx));
          const y = Math.max(4, currentY + offset.dy);
          nodes.push({ st, x, y, w: nodeW, h: nodeH });
        });

        currentY += nodeH + rowGap;
      }
    }

    const maxBottom = nodes.reduce((m, n) => Math.max(m, n.y + n.h), 120);
    return { nodes, totalHeight: maxBottom + padY };
  }, [schedule, viewWidth, isCompact, maxPerRow, dragOffsets]);

  const nodeById = useMemo(() => {
    const map = new Map<string, PositionedNode>();
    for (const n of layout.nodes) map.set(n.st.task.id, n);
    return map;
  }, [layout.nodes]);

  const criticalEdgeSet = useMemo(
    () => new Set(schedule.criticalEdgeKeys),
    [schedule.criticalEdgeKeys]
  );

  const edges = useMemo(() => {
    const list: {
      key: string;
      from: PositionedNode;
      to: PositionedNode;
      isCritical: boolean;
      isLateTarget: boolean;
      isPulsing: boolean;
    }[] = [];
    for (const toNode of layout.nodes) {
      for (const pid of toNode.st.task.prerequisiteIds) {
        const fromNode = nodeById.get(pid);
        if (!fromNode) continue;
        const key = `${pid}->${toNode.st.task.id}`;
        list.push({
          key,
          from: fromNode,
          to: toNode,
          isCritical: criticalEdgeSet.has(key),
          isLateTarget: toNode.st.isLate,
          isPulsing: activeRippleEdgeKeys.has(key),
        });
      }
    }
    // Render regular edges first, critical edges on top
    return list.sort((a, b) => Number(a.isCritical) - Number(b.isCritical));
  }, [layout.nodes, nodeById, criticalEdgeSet, activeRippleEdgeKeys]);

  const hasCustomOffsets = Object.keys(dragOffsets).length > 0;
  const selectedScheduled = selectedTaskId ? schedule.taskMap[selectedTaskId] ?? null : null;

  const handlePointerDown = (e: React.PointerEvent<SVGGElement>, taskId: string) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const prev = dragOffsets[taskId] ?? { dx: 0, dy: 0 };
    dragStateRef.current = {
      taskId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initialDx: prev.dx,
      initialDy: prev.dy,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGGElement>) => {
    const state = dragStateRef.current;
    if (!state || !svgRef.current) return;
    const rawDx = e.clientX - state.startClientX;
    const rawDy = e.clientY - state.startClientY;
    if (!state.moved && Math.hypot(rawDx, rawDy) < 6) return;
    state.moved = true;

    const rect = svgRef.current.getBoundingClientRect();
    const scale = rect.width > 0 ? viewWidth / rect.width : 1;
    setDragOffsets((prev) => ({
      ...prev,
      [state.taskId]: {
        dx: state.initialDx + rawDx * scale,
        dy: state.initialDy + rawDy * scale,
      },
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<SVGGElement>, taskId: string) => {
    const state = dragStateRef.current;
    dragStateRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
    if (!state || !state.moved) {
      onSelectTask(selectedTaskId === taskId ? null : taskId);
    }
  };

  return (
    <section
      aria-label="Task dependency graph"
      className="rounded-2xl border border-[#E2DDD2] bg-white shadow-[0_2px_10px_rgba(23,22,20,0.04)] overflow-hidden"
    >
      {/* Graph Header & Legend */}
      <div className="flex flex-col gap-2 border-b border-[#ECE7DC] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-[#171614]" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-[#171614]">Dependency Graph</h2>
          <span className="hidden text-xs text-[#78716C] sm:inline">
            · Tap node for details, drag optional
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] font-medium text-[#57534E]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-[4px] w-5 rounded-full bg-[#1E40AF]" aria-hidden="true" />
            <strong className="text-[#171614]">Critical path</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-[3px] border border-dashed border-[#78716C]" aria-hidden="true" />
            Optional
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#C83226]" aria-hidden="true" />
            Late
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#B45309]" aria-hidden="true" />
            ≤1d buffer
          </span>
          {hasCustomOffsets && (
            <button
              type="button"
              onClick={() => setDragOffsets({})}
              className="inline-flex items-center gap-1 rounded-md border border-[#E2DDD2] bg-[#F6F4EE] px-2 py-0.5 text-[11px] font-semibold text-[#171614] hover:bg-[#EAE5DA]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset layout
            </button>
          )}
        </div>
      </div>

      {/* SVG Canvas Area */}
      <div
        ref={containerRef}
        className="paper-grid relative w-full overflow-hidden px-1 py-2 sm:px-2"
      >
        {!schedule.ok ? (
          <div className="flex min-h-[200px] flex-col items-center justify-center px-6 py-10 text-center">
            <p className="font-display text-base font-bold text-[#9F2218]">
              Graph paused: {schedule.errorType === 'cycle' ? 'Cycle detected' : 'Set daily hours > 0'}
            </p>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#57534E]">
              {schedule.errorMessage}
            </p>
          </div>
        ) : schedule.isEmpty ? (
          <div className="flex min-h-[200px] flex-col items-center justify-center px-6 py-10 text-center">
            <p className="font-display text-base font-bold text-[#171614]">No tasks yet</p>
            <p className="mt-1 text-xs text-[#57534E]">
              Add your first assignment or tap Load Sample to inspect the dependency chain.
            </p>
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${viewWidth} ${layout.totalHeight}`}
            className="block h-auto w-full touch-pan-y select-none"
            role="img"
            aria-label={`Dependency graph of ${schedule.tasks.length} tasks with ${schedule.criticalPathIds.length} tasks on the critical path`}
          >
            <defs>
              <marker
                id="arrow-regular"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 1 1 L 9 5 L 1 9 z" fill="#A8A29E" />
              </marker>
              <marker
                id="arrow-critical"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 0.5 L 9.5 5 L 0 9.5 z" fill="#1E40AF" />
              </marker>
              <marker
                id="arrow-late"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 0.5 L 9.5 5 L 0 9.5 z" fill="#C83226" />
              </marker>
            </defs>

            {/* Dependency Edges */}
            <g>
              {edges.map((edge) => {
                const startX = edge.from.x + edge.from.w / 2;
                const startY = edge.from.y + edge.from.h;
                const endX = edge.to.x + edge.to.w / 2;
                const endY = edge.to.y;
                const goingDown = endY >= startY - 4;

                let d: string;
                if (goingDown) {
                  const midY = startY + (endY - startY) * 0.5;
                  d = `M ${startX} ${startY} C ${startX} ${midY}, ${endX} ${midY}, ${endX} ${endY - 2}`;
                } else {
                  // Wrap-back curve if user dragged a node above its prereq
                  const ctrlX = startX + (endX > startX ? -40 : 40);
                  d = `M ${startX} ${startY} C ${ctrlX} ${startY + 24}, ${ctrlX} ${endY - 24}, ${endX} ${endY - 2}`;
                }

                const strokeColor = edge.isCritical
                  ? edge.isLateTarget
                    ? '#C83226'
                    : '#1E40AF'
                  : edge.isPulsing
                    ? '#C83226'
                    : '#B5AEA0';

                const strokeWidth = edge.isCritical ? 4 : edge.isPulsing ? 2.5 : 1.5;
                const markerEnd = edge.isCritical
                  ? edge.isLateTarget
                    ? 'url(#arrow-late)'
                    : 'url(#arrow-critical)'
                  : 'url(#arrow-regular)';

                return (
                  <path
                    key={edge.key}
                    d={d}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    markerEnd={markerEnd}
                    className={edge.isPulsing ? 'edge-pulse' : undefined}
                    opacity={edge.isCritical || edge.isPulsing ? 1 : 0.78}
                  />
                );
              })}
            </g>

            {/* Task Nodes */}
            <g>
              {layout.nodes.map((node) => {
                const { st, x, y, w, h } = node;
                const isSelected = selectedTaskId === st.task.id;
                const slip = rippledSlips[st.task.id];
                const isRippled = typeof slip === 'number' && slip > 0;

                const accentColor = st.isCompleted
                  ? '#0F6B4E'
                  : st.isLate
                    ? '#C83226'
                    : st.isAtRisk
                      ? '#B45309'
                      : st.isOnCriticalPath
                        ? '#1E40AF'
                        : '#0F6B4E';

                const borderColor = isSelected
                  ? '#171614'
                  : st.isLate
                    ? '#C83226'
                    : st.isOnCriticalPath
                      ? '#1E40AF'
                      : st.isAtRisk
                        ? '#D97706'
                        : '#D4CEC1';

                const fillColor = st.isCompleted
                  ? '#F1F7F4'
                  : st.isLate
                    ? '#FFF7F6'
                    : isSelected
                      ? '#FBF9F4'
                      : '#FFFFFF';

                const borderWidth = isSelected ? 3 : st.isOnCriticalPath ? 2.5 : st.isLate ? 2 : 1.25;
                const titleChars = isCompact ? 17 : 23;
                const statusChipText = st.isCompleted
                  ? 'DONE'
                  : st.isLate && st.bufferDays !== null
                    ? `+${Math.abs(st.bufferDays)}d LATE`
                    : st.bufferDays !== null && st.bufferDays <= 1
                      ? `${st.bufferDays}d BUF`
                      : st.bufferDays !== null
                        ? `${st.bufferDays}d buf`
                        : '';

                const statusChipBg = st.isCompleted
                  ? '#E7F5EE'
                  : st.isLate
                    ? '#C83226'
                    : st.isAtRisk
                      ? '#FEF3C7'
                      : '#F2EFE8';

                const statusChipFg = st.isCompleted
                  ? '#0B543C'
                  : st.isLate
                    ? '#FFFFFF'
                    : st.isAtRisk
                      ? '#92400E'
                      : '#57534E';

                return (
                  <g
                    key={st.task.id}
                    className={`cursor-pointer outline-none ${isRippled ? 'domino-ripple' : ''}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`${st.task.title}, ${st.isCompleted ? 'completed' : st.isLate ? 'late' : st.isAtRisk ? 'at risk' : 'on track'}${st.isOnCriticalPath ? ', critical path' : ''}. Tap for details.`}
                    onPointerDown={(e) => handlePointerDown(e, st.task.id)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={(e) => handlePointerUp(e, st.task.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectTask(selectedTaskId === st.task.id ? null : st.task.id);
                      }
                    }}
                  >
                    {/* Card shadow */}
                    <rect
                      x={x}
                      y={y + 2}
                      width={w}
                      height={h}
                      rx={10}
                      fill="rgba(23,22,20,0.06)"
                    />

                    {/* Main Node Surface */}
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx={10}
                      fill={fillColor}
                      stroke={borderColor}
                      strokeWidth={borderWidth}
                      strokeDasharray={st.task.optional && !isSelected ? '5 3' : undefined}
                    />

                    {/* Left Status Bar */}
                    <rect
                      x={x + 1}
                      y={y + 8}
                      width={4}
                      height={h - 16}
                      rx={2}
                      fill={accentColor}
                    />

                    {/* Top Meta Row: Subject + Critical/Optional Label */}
                    <text
                      x={x + 12}
                      y={y + 18}
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                      fill="#57534E"
                    >
                      {truncateText(st.task.subject || 'TASK', 8)}
                    </text>

                    {st.isOnCriticalPath && (
                      <g>
                        <rect
                          x={x + w - (isCompact ? 54 : 60)}
                          y={y + 8}
                          width={isCompact ? 46 : 52}
                          height={15}
                          rx={4}
                          fill={st.isLate ? '#C83226' : '#1E40AF'}
                        />
                        <text
                          x={x + w - (isCompact ? 31 : 34)}
                          y={y + 18.5}
                          textAnchor="middle"
                          fontSize="8.5"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                          fill="#FFFFFF"
                        >
                          CRITICAL
                        </text>
                      </g>
                    )}

                    {!st.isOnCriticalPath && st.task.optional && (
                      <g>
                        <rect
                          x={x + w - 40}
                          y={y + 8}
                          width={32}
                          height={15}
                          rx={4}
                          fill="#F2EFE8"
                          stroke="#C7C0B2"
                          strokeWidth="0.8"
                        />
                        <text
                          x={x + w - 24}
                          y={y + 18.5}
                          textAnchor="middle"
                          fontSize="8.5"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                          fill="#57534E"
                        >
                          OPT
                        </text>
                      </g>
                    )}

                    {/* Title */}
                    <text
                      x={x + 12}
                      y={y + 40}
                      fontSize={isCompact ? '11.5' : '12.5'}
                      fontWeight="700"
                      fontFamily="Space Grotesk, DM Sans, sans-serif"
                      fill={st.isCompleted ? '#57534E' : '#171614'}
                      textDecoration={st.isCompleted ? 'line-through' : undefined}
                    >
                      {truncateText(st.task.title, titleChars)}
                    </text>

                    {/* Hours & Finish Date */}
                    <text
                      x={x + 12}
                      y={y + 58}
                      fontSize="10"
                      fontWeight="500"
                      fontFamily="JetBrains Mono, monospace"
                      fill="#57534E"
                    >
                      {st.isCompleted
                        ? `${st.task.estimatedHours}h done`
                        : `${st.remainingHours}h · ${formatShortDate(st.finishDate)}`}
                    </text>

                    {/* Bottom Status Pill & Deadline */}
                    <text
                      x={x + 12}
                      y={y + 74}
                      fontSize="9.5"
                      fontWeight="500"
                      fontFamily="DM Sans, sans-serif"
                      fill="#78716C"
                    >
                      Due {formatShortDate(st.task.deadline)}
                    </text>

                    {statusChipText && (
                      <g>
                        <rect
                          x={x + w - (isCompact ? 54 : 60)}
                          y={y + 62}
                          width={isCompact ? 46 : 52}
                          height={16}
                          rx={4}
                          fill={statusChipBg}
                        />
                        <text
                          x={x + w - (isCompact ? 31 : 34)}
                          y={y + 73}
                          textAnchor="middle"
                          fontSize="8.5"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                          fill={statusChipFg}
                        >
                          {statusChipText}
                        </text>
                      </g>
                    )}

                    {/* Floating Domino Slip Pill */}
                    {isRippled && (
                      <g>
                        <rect
                          x={x + w / 2 - 20}
                          y={y - 11}
                          width={40}
                          height={18}
                          rx={9}
                          fill="#C83226"
                        />
                        <text
                          x={x + w / 2}
                          y={y + 1.5}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                          fill="#FFFFFF"
                        >
                          +{slip}d
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        )}

        {/* Mobile hint strip */}
        {schedule.ok && schedule.tasks.length > 0 && (
          <div className="mt-1 flex items-center justify-center gap-1.5 pb-1 text-[11px] text-[#78716C] sm:hidden">
            <Move className="h-3 w-3" aria-hidden="true" />
            <span>Tap any card for details · Drag to rearrange</span>
          </div>
        )}
      </div>

      {/* Selected Node Detail Inspector */}
      {selectedScheduled && (
        <div
          aria-label="Selected task details"
          className="animate-sheet-in border-t border-[#E2DDD2] bg-[#FCFBFA] p-4 sm:p-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono-num rounded bg-[#ECE7DC] px-2 py-0.5 text-[10px] font-bold text-[#171614]">
                  {selectedScheduled.task.subject}
                </span>
                {selectedScheduled.isOnCriticalPath && (
                  <span className="font-mono-num rounded bg-[#1E40AF] px-2 py-0.5 text-[10px] font-bold text-white">
                    CRITICAL PATH
                  </span>
                )}
                {selectedScheduled.task.optional && (
                  <span className="font-mono-num rounded border border-[#C7C0B2] bg-white px-2 py-0.5 text-[10px] font-bold text-[#57534E]">
                    OPTIONAL
                  </span>
                )}
                <span
                  className={`font-mono-num rounded px-2 py-0.5 text-[10px] font-bold ${
                    selectedScheduled.isCompleted
                      ? 'bg-[#E7F5EE] text-[#0B543C]'
                      : selectedScheduled.isLate
                        ? 'bg-[#C83226] text-white'
                        : selectedScheduled.isAtRisk
                          ? 'bg-[#FEF3C7] text-[#92400E]'
                          : 'bg-[#E7F5EE] text-[#0B543C]'
                  }`}
                >
                  {selectedScheduled.isCompleted
                    ? 'COMPLETED'
                    : selectedScheduled.isLate && selectedScheduled.bufferDays !== null
                      ? `LATE BY ${Math.abs(selectedScheduled.bufferDays)}D`
                      : selectedScheduled.bufferDays !== null
                        ? `${selectedScheduled.bufferDays}D BUFFER`
                        : 'SCHEDULED'}
                </span>
              </div>
              <h3 className="mt-1.5 font-display text-lg font-bold text-[#171614]">
                {selectedScheduled.task.title}
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-[#44403C]">
                {selectedScheduled.bottleneckReason}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectTask(null)}
              aria-label="Close task details"
              className="rounded-lg border border-[#E2DDD2] bg-white p-1.5 text-[#57534E] hover:bg-[#F6F4EE] hover:text-[#171614]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div className="rounded-lg border border-[#ECE7DC] bg-white px-2.5 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#78716C]">
                Hours Left
              </p>
              <p className="font-mono-num mt-0.5 font-bold text-[#171614]">
                {selectedScheduled.remainingHours} / {selectedScheduled.task.estimatedHours}h
              </p>
            </div>
            <div className="rounded-lg border border-[#ECE7DC] bg-white px-2.5 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#78716C]">
                Projected Finish
              </p>
              <p className="font-mono-num mt-0.5 font-bold text-[#171614]">
                {selectedScheduled.isCompleted
                  ? 'Done'
                  : formatShortDate(selectedScheduled.finishDate)}
              </p>
            </div>
            <div className="rounded-lg border border-[#ECE7DC] bg-white px-2.5 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#78716C]">
                Deadline
              </p>
              <p className="font-mono-num mt-0.5 font-bold text-[#171614]">
                {formatShortDate(selectedScheduled.task.deadline)}
              </p>
            </div>
            <div className="rounded-lg border border-[#ECE7DC] bg-white px-2.5 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#78716C]">
                Blocks
              </p>
              <p className="font-mono-num mt-0.5 font-bold text-[#171614]">
                {selectedScheduled.downstreamCount} task
                {selectedScheduled.downstreamCount === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          {/* Tappable Dependency Links */}
          {(selectedScheduled.task.prerequisiteIds.length > 0 ||
            selectedScheduled.directDependentIds.length > 0) && (
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs">
              {selectedScheduled.task.prerequisiteIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[#78716C]">Needs:</span>
                  {selectedScheduled.task.prerequisiteIds.map((pid) => {
                    const pTask = schedule.taskMap[pid];
                    if (!pTask) return null;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => onSelectTask(pid)}
                        className="rounded-md border border-[#E2DDD2] bg-white px-2 py-0.5 font-medium text-[#171614] hover:border-[#171614]"
                      >
                        {pTask.task.title}
                      </button>
                    );
                  })}
                </div>
              )}
              {selectedScheduled.directDependentIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[#78716C]">Unlocks:</span>
                  {selectedScheduled.directDependentIds.map((did) => {
                    const dTask = schedule.taskMap[did];
                    if (!dTask) return null;
                    return (
                      <button
                        key={did}
                        type="button"
                        onClick={() => onSelectTask(did)}
                        className="rounded-md border border-[#E2DDD2] bg-white px-2 py-0.5 font-medium text-[#171614] hover:border-[#171614]"
                      >
                        {dTask.task.title}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleComplete(selectedScheduled.task.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F6B4E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0B543C]"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {selectedScheduled.isCompleted ? 'Reopen Task' : 'Mark Done'}
            </button>
            <button
              type="button"
              onClick={() => onEditTask(selectedScheduled.task.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#171614] bg-white px-3.5 py-2 text-xs font-bold text-[#171614] hover:bg-[#F6F4EE]"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              Edit Task
            </button>
            {deleteConfirmId === selectedScheduled.task.id ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onDeleteTask(selectedScheduled.task.id);
                    setDeleteConfirmId(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#C83226] px-3 py-2 text-xs font-bold text-white hover:bg-[#A9271D]"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteConfirmId(null)}
                  className="rounded-lg border border-[#E2DDD2] bg-white px-2.5 py-2 text-xs font-semibold text-[#57534E]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setDeleteConfirmId(selectedScheduled.task.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#F2C3BF] bg-[#FDECEC] px-3 py-2 text-xs font-bold text-[#9F2218] hover:bg-[#FBD9D6]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Delete
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
