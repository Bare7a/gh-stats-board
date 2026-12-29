#!/usr/bin/env bun
import { Output } from "./output";
import { run } from "./run";

process.exitCode = await run(process.argv.slice(2), {
  cwd: process.cwd(),
  variables: process.env,
  output: new Output(process.env),
});
