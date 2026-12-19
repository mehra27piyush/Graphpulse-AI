import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, Share2, X } from 'lucide-react';
import type { MissTodayResult, RescuePlanResult, ScheduleResult, Settings } from '../types';
import { formatShortDate } from '../utils/dates';

interface ShareCardProps {
  open: boolean;
  schedule: ScheduleResult;
  settings: Settings;
  missResult: MissTodayResult | null;
  rescuePlan: RescuePlanResult;
  onClose: () => void;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  const words = text.split(' ');
  let line = '';
  let linesDrawn = 0;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      linesDrawn++;
      if (linesDrawn >= maxLines) {
        ctx.fillText(`${line.slice(0, Math.max(1, line.length - 1))}…`, x, y);
        return y + lineHeight;
      }
      ctx.fillText(line, x, y);
      line = words[i];
      y += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

function drawShareCardCanvas(
  canvas: HTMLCanvasElement,
  schedule: ScheduleResult,
  settings: Settings,
  missResult: MissTodayResult | null,
  rescuePlan: RescuePlanResult
) {
  const W = 1080;
  const H = 1920;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Warm architectural paper background
  ctx.fillStyle = '#F6F4EE';
  ctx.fillRect(0, 0, W, H);

  // Subtle dot grid
  ctx.fillStyle = 'rgba(23, 22, 20, 0.06)';
  for (let x = 40; x < W; x += 40) {
    for (let y = 40; y < H; y += 40) {
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Top accent bar
  const isAlert = schedule.status === 'Domino Alert' || !schedule.ok;
  const isRisk = schedule.status === 'At Risk';
  const accent = isAlert ? '#C83226' : isRisk ? '#B45309' : '#0F6B4E';
  const accentSoft = isAlert ? '#FDECEC' : isRisk ? '#FEF3C7' : '#E7F5EE';

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, W, 22);

  // Header brand
  ctx.fillStyle = '#171614';
  ctx.font = '700 44px "Space Grotesk", "DM Sans", sans-serif';
  ctx.fillText('GraphPulse AI', 76, 130);

  ctx.fillStyle = '#57534E';
  ctx.font = '500 30px "DM Sans", sans-serif';
  ctx.fillText('Missed one day? See what falls next.', 76, 180);

  // Status Pill
  roundRect(ctx, 76, 238, 360, 74, 37);
  ctx.fillStyle = accentSoft;
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.font = '700 32px "JetBrains Mono", monospace';
  const statusText = schedule.ok ? schedule.status.toUpperCase() : 'SCHEDULE BLOCKED';
  ctx.fillText(statusText, 118, 286);

  // Hero Metric Card
  roundRect(ctx, 76, 360, W - 152, 340, 32);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E2DDD2';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#78716C';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText('PROJECTED FINISH DATE', 128, 434);

  ctx.fillStyle = '#171614';
  ctx.font = '700 108px "Space Grotesk", sans-serif';
  const finishLabel =
    schedule.ok && schedule.overallFinishDate
      ? formatShortDate(schedule.overallFinishDate)
      : schedule.allCompleted
        ? 'Done'
        : '—';
  ctx.fillText(finishLabel, 128, 558);

  const subline =
    missResult && !missResult.alreadyMissed
      ? missResult.summaryText
      : schedule.lateTaskIds.length > 0
        ? `${schedule.lateTaskIds.length} task${schedule.lateTaskIds.length === 1 ? '' : 's'} past deadline`
        : schedule.smallestBufferDays !== null
          ? `Smallest buffer: ${schedule.smallestBufferDays} day${schedule.smallestBufferDays === 1 ? '' : 's'}`
          : 'No active bottlenecks';
  ctx.fillStyle = accent;
  ctx.font = '700 32px "DM Sans", sans-serif';
  wrapText(ctx, subline, 128, 628, W - 256, 40, 1);

  // Mini stats strip
  const statsY = 740;
  const statW = (W - 152 - 48) / 3;
  const stats = [
    { label: 'STUDY PACE', value: `${settings.dailyStudyHours.toFixed(1)}h/day` },
    { label: 'HOURS LEFT', value: `${schedule.totalRemainingHours}h` },
    { label: 'CRITICAL CHAIN', value: `${schedule.criticalPathHours}h` },
  ];
  stats.forEach((s, i) => {
    const sx = 76 + i * (statW + 24);
    roundRect(ctx, sx, statsY, statW, 150, 24);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2DDD2';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#78716C';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText(s.label, sx + 30, statsY + 56);

    ctx.fillStyle = '#171614';
    ctx.font = '700 46px "Space Grotesk", sans-serif';
    ctx.fillText(s.value, sx + 30, statsY + 114);
  });

  // Critical Path / Slipped Tasks Section
  const sectionY = 948;
  ctx.fillStyle = '#171614';
  ctx.font = '700 34px "Space Grotesk", sans-serif';
  const showSlips = Boolean(missResult && missResult.movedTasks.length > 0 && !missResult.alreadyMissed);
  ctx.fillText(
    showSlips ? 'DOMINO EFFECT AFTER MISSING TODAY' : 'CRITICAL DEPENDENCY CHAIN',
    76,
    sectionY
  );

  const listYStart = sectionY + 34;
  if (showSlips && missResult) {
    const items = missResult.movedTasks.slice(0, 5);
    items.forEach((m, idx) => {
      const cy = listYStart + idx * 96;
      roundRect(ctx, 76, cy, W - 152, 78, 18);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = m.becameLate || m.wasAlreadyLate ? '#C83226' : '#E2DDD2';
      ctx.lineWidth = m.becameLate ? 3 : 2;
      ctx.stroke();

      ctx.fillStyle = '#171614';
      ctx.font = '700 28px "DM Sans", sans-serif';
      ctx.fillText(m.title.slice(0, 26), 110, cy + 49);

      ctx.fillStyle = m.becameLate || m.wasAlreadyLate ? '#C83226' : '#B45309';
      ctx.font = '700 24px "JetBrains Mono", monospace';
      const rightText = `${formatShortDate(m.beforeFinishDate)} → ${formatShortDate(m.afterFinishDate)}`;
      const rw = ctx.measureText(rightText).width;
      ctx.fillText(rightText, W - 110 - rw, cy + 48);
    });
  } else {
    const items = schedule.criticalPathIds.slice(0, 5).map((id) => schedule.taskMap[id]).filter(Boolean);
    items.forEach((st, idx) => {
      const cy = listYStart + idx * 96;
      roundRect(ctx, 76, cy, W - 152, 78, 18);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#1E40AF';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#1E40AF';
      ctx.font = '700 22px "JetBrains Mono", monospace';
      ctx.fillText(`0${idx + 1}`, 108, cy + 48);

      ctx.fillStyle = '#171614';
      ctx.font = '700 28px "DM Sans", sans-serif';
      ctx.fillText(st.task.title.slice(0, 24), 170, cy + 49);

      const rightText = `${st.remainingHours}h · Due ${formatShortDate(st.task.deadline)}`;
      ctx.fillStyle = '#57534E';
      ctx.font = '600 22px "JetBrains Mono", monospace';
      const rw = ctx.measureText(rightText).width;
      ctx.fillText(rightText, W - 110 - rw, cy + 48);
    });
  }

  // Top Rescue Move
  const rescueY = 1500;
  roundRect(ctx, 76, rescueY, W - 152, 230, 28);
  ctx.fillStyle = '#171614';
  ctx.fill();

  ctx.fillStyle = '#A8A29E';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText('TOP RESCUE MOVE', 124, rescueY + 56);

  const topAction = rescuePlan.actions[0];
  ctx.fillStyle = '#F6F4EE';
  ctx.font = '700 38px "Space Grotesk", sans-serif';
  wrapText(
    ctx,
    topAction ? topAction.title : rescuePlan.needed ? rescuePlan.verdictMessage : 'Schedule is healthy — keep your pace.',
    124,
    rescueY + 114,
    W - 248,
    46,
    2
  );

  if (topAction) {
    ctx.fillStyle = '#86EFAC';
    ctx.font = '600 24px "JetBrains Mono", monospace';
    ctx.fillText(
      `${topAction.impactLabel}  ·  ${formatShortDate(topAction.beforeFinishDate)} → ${formatShortDate(topAction.afterFinishDate)}`,
      124,
      rescueY + 194
    );
  }

  // Footer transparency note
  ctx.fillStyle = '#78716C';
  ctx.font = '500 22px "DM Sans", sans-serif';
  ctx.fillText('Deterministic heuristic dependency scheduler · No AI model used', 76, 1824);
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillStyle = '#171614';
  ctx.fillText('graphpulse-ai', W - 260, 1824);
}

export const ShareCard: React.FC<ShareCardProps> = ({
  open,
  schedule,
  settings,
  missResult,
  rescuePlan,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);

  useEffect(() => {
    setCanNativeShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  }, []);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    setFeedback(null);
    drawShareCardCanvas(canvasRef.current, schedule, settings, missResult, rescuePlan);
  }, [open, schedule, settings, missResult, rescuePlan]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleDownload = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `graphpulse-ai-${settings.startDate}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    setFeedback('Downloaded 1080×1920 PNG card.');
  }, [settings.startDate]);

  const handleShare = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (!blob) {
        handleDownload();
        return;
      }
      const file = new File([blob], `graphpulse-ai-${settings.startDate}.png`, {
        type: 'image/png',
      });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'GraphPulse AI Result',
          text: 'Missed one day? See what falls next.',
          files: [file],
        });
        setFeedback('Shared successfully.');
      } else {
        handleDownload();
        setFeedback('Web Share for images not supported here — downloaded PNG instead.');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      handleDownload();
    }
  }, [handleDownload, settings.startDate]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#171614]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Share result card"
      onClick={onClose}
    >
      <div
        className="animate-sheet-in flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#E2DDD2] bg-[#FCFBFA] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#ECE7DC] bg-white px-5 py-3.5">
          <div>
            <h2 className="font-display text-base font-bold text-[#171614]">Share Result Card</h2>
            <p className="text-[11px] text-[#57534E]">1080×1920 vertical PNG ready for stories</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share modal"
            className="rounded-lg border border-[#E2DDD2] bg-white p-1.5 text-[#57534E] hover:bg-[#F6F4EE]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-1 flex-col items-center overflow-y-auto bg-[#EDEAE2] p-4">
          <canvas
            ref={canvasRef}
            className="max-h-[54vh] w-auto rounded-xl border border-[#D4CEC1] shadow-lg"
            aria-label="Preview of 1080 by 1920 GraphPulse AI result card"
          />
          {feedback && (
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#E7F5EE] px-3 py-1 text-xs font-semibold text-[#0B543C]">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {feedback}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 border-t border-[#ECE7DC] bg-white p-4 sm:flex-row">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#171614] px-4 py-3 text-sm font-bold text-[#F6F4EE] hover:bg-[#2C2A27]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download PNG
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#171614] bg-white px-4 py-3 text-sm font-bold text-[#171614] hover:bg-[#F6F4EE]"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            {canNativeShare ? 'Share Image' : 'Save & Share'}
          </button>
        </div>
      </div>
    </div>
  );
};
