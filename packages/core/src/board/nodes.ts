import type { ThemeColors } from "../config/types";
import type { Shade } from "../stats/shading";
import type { IconName } from "./icons";

// A laid-out board is a tree of boxes. Both themes draw the same one, and the tests walk it.

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A theme colour, a heatmap shade or a fixed colour. */
export type Paint = Exclude<keyof ThemeColors, "graph"> | { shade: Shade } | { hex: string };

export type SceneNode = Panel | Group | Block | Cells | Text | Icon;

/** A filled, rounded box: a frame, a section or a tile. */
export interface Panel {
  type: "panel";
  name: string;
  box: Box;
  fill: Paint;
  radius: number;
  children: SceneNode[];
}

/** Draws nothing itself. */
export interface Group {
  type: "group";
  name: string;
  box: Box;
  children: SceneNode[];
}

/** A bar, a slice, a dot or a divider. */
export interface Block {
  type: "block";
  name: string;
  box: Box;
  fill: Paint;
  /** The left and the right corners. */
  radius: [left: number, right: number];
}

/** The squares of a heatmap. */
export interface Cells {
  type: "cells";
  box: Box;
  size: number;
  radius: number;
  cells: { x: number; y: number; shade: Shade }[];
}

/** One line of text in its room. */
export interface Text {
  type: "text";
  box: Box;
  text: string;
  size: number;
  bold: boolean;
  spacing: number;
  fill: Paint;
  align: "start" | "middle" | "end";
  /** Right after the text, such as a unit. */
  suffix?: { text: string; size: number; fill: Paint };
}

export interface Icon {
  type: "icon";
  box: Box;
  icon: IconName;
  fill: Paint;
}

export interface Scene {
  /** A panel if it has a frame. */
  board: Panel | Group;
  /** CSS font stack for every text. */
  fontFamily: string;
  /** The size of most texts. */
  fontSize: number;
  title: string;
  /** The numbers, for people who can't see the board. */
  description: string;
}
