import type { ThemeColors } from "../config/types";
import { escapeXml } from "../escape";
import { iconPath } from "./icons";
import type { Block, Cells, Icon, Paint, Panel, Scene, SceneNode, Text } from "./nodes";

/** In one theme's colours. */
export function drawSvg(scene: Scene, colors: ThemeColors): string {
  const { board, fontFamily, title, description } = scene;
  const { width, height } = board.box;
  const size = `width="${round(width)}" height="${round(height)}"`;
  // What most texts share is said once.
  const type = `font-family="${escapeXml(fontFamily)}" font-size="${round(scene.fontSize)}"`;
  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${round(width)} ${round(height)}" role="img" ${type} fill="${color("text", colors)}">`,
    `<title>${escapeXml(title)}</title>`,
    `<desc>${escapeXml(description)}</desc>`,
    ...drawNode(board, colors, scene.fontSize),
    "</svg>",
  ];
  return `${lines.join("\n")}\n`;
}

function drawNode(node: SceneNode, colors: ThemeColors, fontSize: number): string[] {
  switch (node.type) {
    case "panel":
      return [
        drawPanel(node, colors),
        ...node.children.flatMap((child) => drawNode(child, colors, fontSize)),
      ];
    case "group":
      return node.children.flatMap((child) => drawNode(child, colors, fontSize));
    case "block":
      return [drawBlock(node, colors)];
    case "cells":
      return drawCells(node, colors);
    case "text":
      return [drawText(node, colors, fontSize)];
    case "icon":
      return [drawIcon(node, colors)];
  }
}

/** The border is inside the box, so the image doesn't cut it off. */
function drawPanel({ box, fill, radius }: Panel, colors: ThemeColors): string {
  const position = attributes({
    x: box.x + 0.5,
    y: box.y + 0.5,
    width: box.width - 1,
    height: box.height - 1,
    rx: Math.max(0, radius - 0.5),
  });
  return `<rect ${position} fill="${color(fill, colors)}" stroke="${escapeXml(colors.border)}"/>`;
}

function drawBlock({ box, fill, radius }: Block, colors: ThemeColors): string {
  const [left, right] = radius;
  const paint = `fill="${color(fill, colors)}"`;
  if (left === right) {
    return `<rect ${attributes({ ...box, rx: left })} ${paint}/>`;
  }
  // A rect can't have only one round end.
  const { x, y, width, height } = box;
  const path = [
    `M${round(x + left)} ${round(y)}`,
    `H${round(x + width - right)}`,
    corner(right, right, right),
    `V${round(y + height - right)}`,
    corner(right, -right, right),
    `H${round(x + left)}`,
    corner(left, -left, -left),
    `V${round(y + left)}`,
    corner(left, left, -left),
    "Z",
  ];
  return `<path d="${path.join("")}" ${paint}/>`;
}

function corner(radius: number, dx: number, dy: number): string {
  if (radius === 0) return "";
  return `a${round(radius)} ${round(radius)} 0 0 1 ${round(dx)} ${round(dy)}`;
}

/** Grouped by shade, for a smaller file. */
function drawCells({ cells, size, radius }: Cells, colors: ThemeColors): string[] {
  const side = round(size);
  const corners = radius === 0 ? "" : ` rx="${round(radius)}"`;
  return colors.graph.flatMap((fill, shade) => {
    const squares = cells
      .filter((cell) => cell.shade === shade)
      .map(
        ({ x, y }) =>
          `<rect x="${tenth(x)}" y="${tenth(y)}" width="${side}" height="${side}"${corners}/>`,
      );
    return squares.length === 0 ? [] : [`<g fill="${escapeXml(fill)}">${squares.join("")}</g>`];
  });
}

function drawText(node: Text, colors: ThemeColors, fontSize: number): string {
  const { box, size, align, suffix } = node;
  const x = { start: box.x, middle: box.x + box.width / 2, end: box.x + box.width }[align];
  // Digits are about 0.72 of the font size, so this centres them.
  const y = box.y + box.height / 2 + size * 0.36;
  const parts = [
    `x="${round(x)}" y="${round(y)}"`,
    size === fontSize ? "" : `font-size="${round(size)}"`,
    node.bold ? 'font-weight="600"' : "",
    node.spacing === 0 ? "" : `letter-spacing="${round(node.spacing)}"`,
    align === "start" ? "" : `text-anchor="${align}"`,
    node.fill === "text" ? "" : `fill="${color(node.fill, colors)}"`,
  ];
  const after =
    suffix === undefined
      ? ""
      : ` <tspan font-size="${round(suffix.size)}" font-weight="400" fill="${color(suffix.fill, colors)}">${escapeXml(suffix.text)}</tspan>`;
  return `<text ${parts.filter((part) => part !== "").join(" ")}>${escapeXml(node.text)}${after}</text>`;
}

function drawIcon({ box, icon, fill }: Icon, colors: ThemeColors): string {
  const scale = box.width / 16;
  const place = `translate(${round(box.x)} ${round(box.y)})${scale === 1 ? "" : ` scale(${round(scale)})`}`;
  return `<path transform="${place}" fill="${color(fill, colors)}" d="${iconPath(icon)}"/>`;
}

function color(paint: Paint, colors: ThemeColors): string {
  if (typeof paint === "string") return escapeXml(colors[paint]);
  return escapeXml("hex" in paint ? paint.hex : colors.graph[paint.shade]);
}

function attributes(values: Record<string, number>): string {
  return Object.entries(values)
    .filter(([name, value]) => name !== "rx" || value > 0)
    .map(([name, value]) => `${name}="${round(value)}"`)
    .join(" ");
}

/** Two decimals keep files small and the same everywhere. */
function round(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/** For the hundreds of squares. */
function tenth(value: number): string {
  return String(Math.round(value * 10) / 10);
}
