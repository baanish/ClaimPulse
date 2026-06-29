import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

import type { DemoSlide } from "../demo/demoSlides.ts";

export type SlideCanvasHandle = {
  toDataUrl: () => string;
};

type SlideCanvasProps = {
  slide: DemoSlide;
};

const WIDTH = 1280;
const HEIGHT = 720;

const colors = {
  bg: "#f6f6f3",
  paper: "#ffffff",
  text: "#171717",
  muted: "#595959",
  faint: "#f0f0ed",
  green: "#147a45",
  amber: "#9a5a00",
  red: "#b42318",
  line: "#d7d7d2",
};

const roundedRect = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) => {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
  context.closePath();
};

const drawText = (
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
) => {
  const words = text.split(" ");
  let line = "";
  let cursorY = y;

  words.forEach((word) => {
    const candidate = line ? `${line} ${word}` : word;
    if (context.measureText(candidate).width > maxWidth && line) {
      context.fillText(line, x, cursorY);
      line = word;
      cursorY += lineHeight;
      return;
    }
    line = candidate;
  });

  if (line) {
    context.fillText(line, x, cursorY);
  }
};

const drawLabel = (
  context: CanvasRenderingContext2D,
  label: string,
  value: string,
  x: number,
  y: number,
  tone: keyof Pick<typeof colors, "green" | "amber" | "red">,
) => {
  context.fillStyle = colors.muted;
  context.font = '500 18px "SF Pro Text", -apple-system, BlinkMacSystemFont, sans-serif';
  context.fillText(label, x, y);

  context.fillStyle = colors[tone];
  context.font = '650 32px "SF Pro Text", -apple-system, BlinkMacSystemFont, sans-serif';
  context.fillText(value, x, y + 42);
};

export const SlideCanvas = forwardRef<SlideCanvasHandle, SlideCanvasProps>(({ slide }, ref) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      toDataUrl: () => canvasRef.current?.toDataURL("image/png") ?? "",
    }),
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    context.clearRect(0, 0, WIDTH, HEIGHT);

    context.fillStyle = colors.bg;
    context.fillRect(0, 0, WIDTH, HEIGHT);

    context.fillStyle = colors.paper;
    roundedRect(context, 52, 42, 1176, 636, 8);
    context.fill();
    context.strokeStyle = colors.line;
    context.lineWidth = 1;
    context.stroke();

    context.fillStyle = colors.text;
    context.font = '650 44px "SF Pro Display", "SF Pro Text", -apple-system, BlinkMacSystemFont, sans-serif';
    context.fillText(slide.title, 88, 106);

    context.fillStyle = colors.muted;
    context.font = '400 22px "SF Pro Text", -apple-system, BlinkMacSystemFont, sans-serif';
    context.fillText(slide.subtitle, 90, 142);

    const metricX = [735, 885, 1035];
    slide.metrics.forEach((metric, index) => {
      drawLabel(context, metric.label, metric.value, metricX[index] ?? 735, 92, metric.tone);
    });

    const tableX = 88;
    const tableY = 198;
    const tableWidth = 1104;
    const rowHeight = 76;
    const columns = [tableX, tableX + 330, tableX + 635, tableX + 925, tableX + tableWidth];

    context.fillStyle = colors.faint;
    roundedRect(context, tableX, tableY, tableWidth, 56, 6);
    context.fill();
    context.strokeStyle = colors.line;
    context.stroke();

    const headers = ["Workstream", "Owner", "Today", "Status"];
    context.fillStyle = colors.muted;
    context.font = '600 16px "SF Pro Text", -apple-system, BlinkMacSystemFont, sans-serif';
    headers.forEach((header, index) => {
      context.fillText(header, columns[index] + 18, tableY + 35);
    });

    const rows = [
      {
        topic: "Onboarding refresh",
        claim: "Sam",
        source: "Review empty states and invite copy",
        status: "On track",
        tone: "green" as const,
      },
      {
        topic: "Pilot dashboard",
        claim: "Nora",
        source: "Waiting on final screenshots",
        status: "Blocked",
        tone: "red" as const,
      },
      {
        topic: "Support macros",
        claim: "Lee",
        source: "Merge duplicate replies into sheet",
        status: "Review",
        tone: "amber" as const,
      },
      {
        topic: "Launch checklist",
        claim: "Ari",
        source: "Confirm owners for remaining tasks",
        status: "Due Thu",
        tone: "amber" as const,
      },
    ];

    rows.forEach((row, index) => {
      const y = tableY + 56 + index * rowHeight;
      context.fillStyle = index % 2 === 0 ? colors.paper : "#fafaf8";
      context.fillRect(tableX, y, tableWidth, rowHeight);
      context.strokeStyle = colors.line;
      context.beginPath();
      context.moveTo(tableX, y + rowHeight);
      context.lineTo(tableX + tableWidth, y + rowHeight);
      context.stroke();

      context.fillStyle = colors.text;
      context.font = '600 20px "SF Pro Text", -apple-system, BlinkMacSystemFont, sans-serif';
      drawText(context, row.topic, columns[0] + 18, y + 32, 250, 24);

      context.fillStyle = colors.text;
      context.font = '450 18px "SF Pro Text", -apple-system, BlinkMacSystemFont, sans-serif';
      drawText(context, row.claim, columns[1] + 18, y + 30, 260, 23);

      context.fillStyle = colors.muted;
      context.font = '450 17px "SF Pro Text", -apple-system, BlinkMacSystemFont, sans-serif';
      drawText(context, row.source, columns[2] + 18, y + 30, 250, 22);

      context.fillStyle = colors[row.tone];
      context.font = '650 18px "SF Pro Text", -apple-system, BlinkMacSystemFont, sans-serif';
      drawText(context, row.status, columns[3] + 18, y + 35, 150, 22);
    });

    context.strokeStyle = colors.line;
    columns.slice(1, -1).forEach((x) => {
      context.beginPath();
      context.moveTo(x, tableY);
      context.lineTo(x, tableY + 56 + rows.length * rowHeight);
      context.stroke();
    });

    context.fillStyle = colors.muted;
    context.font = '450 16px "SF Pro Text", -apple-system, BlinkMacSystemFont, sans-serif';
    context.fillText(slide.footer, 90, 640);
  }, [slide]);

  return (
    <figure className="slide-frame" aria-label={`${slide.title} slide`}>
      <canvas ref={canvasRef} className="slide-canvas" width={WIDTH} height={HEIGHT} />
      <figcaption className="sr-only">
        {slide.title}. {slide.bullets.join(". ")}.
      </figcaption>
    </figure>
  );
});

SlideCanvas.displayName = "SlideCanvas";
