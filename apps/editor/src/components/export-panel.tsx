import {
  type Config,
  neededData,
  TOKEN_PERMISSIONS,
  TOKEN_SECRET,
  type WorkflowTime,
} from "@gh-stats-board/core";
import { type KeyboardEvent, type ReactNode, type RefObject, useId, useState } from "react";

import { useCopy } from "../copy";
import {
  type Branch,
  editFileUrl,
  type ExportFile,
  exportFiles,
  newFileUrl,
  newRepoUrl,
  newSecretUrl,
  newTokenUrl,
  profileRepoUrl,
} from "../github";
import { loadBranch, saveBranch } from "../storage";
import { Button, BUTTON_STYLES, Status } from "./fields";

/** The files to put in the profile repo. */
export function ExportPanel({
  config,
  time,
  headingRef,
}: {
  config: Config;
  time: WorkflowTime;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const id = useId();
  const files = exportFiles(config, time);
  const [openId, setOpenId] = useState<ExportFile["id"]>("config");
  const file = files.find((entry) => entry.id === openId) ?? files[0];
  const [isCopied, copyFile] = useCopy(file?.content ?? "");
  const [branch, setBranch] = useState(loadBranch);
  const otherBranch = branch === "main" ? "master" : "main";
  if (file === undefined) return null;
  const { username } = config;

  /** Arrow keys move between tabs. */
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    // With one of these, it's the browser's, such as for going back.
    if (step === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const tabs = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")];
    const next = tabs.at((files.indexOf(file) + step) % tabs.length);
    next?.focus();
    next?.click();
  };

  return (
    <section aria-labelledby={`${id}-title`}>
      <h2
        ref={headingRef}
        id={`${id}-title`}
        tabIndex={-1}
        className="scroll-mt-6 text-base font-semibold outline-none"
      >
        Put it on your profile
      </h2>
      <p className="mt-1 text-soft">
        {username === undefined ? (
          <>
            Your profile shows the README of the repo that's named like you. Fill in your username
            for links straight to it.
          </>
        ) : (
          <>
            Three files for the <Code>{branch}</Code> branch of{" "}
            <NewTab href={profileRepoUrl(username)}>{`${username}/${username}`}</NewTab>, the repo
            whose README shows up on your profile. If you don't have it yet,{" "}
            <NewTab href={newRepoUrl(username)}>create it</NewTab>, public and with a README.{" "}
            <Button
              look="quiet"
              onClick={() => {
                setBranch(otherBranch);
                saveBranch(otherBranch);
              }}
            >
              Switch to {otherBranch}
            </Button>{" "}
            if that's what its branch is called.
          </>
        )}
      </p>

      <TokenSteps config={config} />

      <div className="mt-4 overflow-hidden rounded-xl border border-line bg-panel">
        <div
          role="tablist"
          aria-label="Files"
          tabIndex={-1}
          onKeyDown={onKeyDown}
          className="flex border-b border-line"
        >
          {files.map((entry, index) => {
            const isOpen = entry.id === file.id;
            return (
              <button
                key={entry.id}
                type="button"
                role="tab"
                id={`${id}-tab-${entry.id}`}
                aria-selected={isOpen}
                aria-controls={`${id}-panel`}
                tabIndex={isOpen ? 0 : -1}
                onClick={() => setOpenId(entry.id)}
                className="flex-1 border-b-2 border-transparent px-3 py-2.5 font-medium text-soft -outline-offset-2! hover:text-ink aria-selected:border-brand aria-selected:text-ink sm:flex-none sm:px-5 forced-colors:border-[Canvas] forced-colors:aria-selected:border-[Highlight]"
              >
                {index + 1}. {entry.label}
              </button>
            );
          })}
        </div>
        <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${file.id}`}>
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <Instructions file={file} time={time} username={username} branch={branch} />
            <div className="flex flex-wrap gap-2">
              <Button look="main" onClick={() => void copyFile()}>
                {isCopied === true ? "Copied" : "Copy"}
              </Button>
              <a
                href={`data:text/plain;charset=utf-8,${encodeURIComponent(file.content)}`}
                download={file.downloadName}
                className={BUTTON_STYLES.normal}
              >
                Download
              </a>
              {username !== undefined && (
                <a
                  href={
                    file.id === "readme"
                      ? editFileUrl(username, branch, file)
                      : newFileUrl(username, branch, file)
                  }
                  target="_blank"
                  rel="noreferrer"
                  // In case GitHub doesn't fill it in.
                  onClick={() => void copyFile()}
                  className={BUTTON_STYLES.normal}
                >
                  {file.id === "readme" ? "Copy and edit on GitHub" : "Create on GitHub"}
                </a>
              )}
            </div>
          </div>
          <Status>
            <span className="sr-only">{isCopied === true && `${file.label} copied`}</span>
            {isCopied === false && (
              <p className="px-5 pb-3 text-xs text-danger">
                The browser didn't allow copying. Select the text below instead.
              </p>
            )}
          </Status>
          <pre
            // Scrollable, so the keyboard has to reach it.
            tabIndex={0}
            role="group"
            aria-label={file.path}
            className="max-h-96 overflow-auto border-t border-line bg-field px-5 py-4 font-mono text-[13px] leading-relaxed -outline-offset-2!"
          >
            {file.content}
          </pre>
        </div>
      </div>
    </section>
  );
}

/** Only for boards that count private work. */
function TokenSteps({ config }: { config: Config }) {
  const permissions = TOKEN_PERMISSIONS[neededData(config).private];
  if (permissions.length === 0) return null;
  const { username } = config;
  return (
    <div className="mt-4 rounded-xl border border-line bg-panel px-5 py-4">
      <h3 className="font-medium">First, a token for your private work</h3>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        <li>
          <NewTab href={newTokenUrl(permissions)}>Create a token</NewTab> on GitHub. What it needs
          is ticked already: {listCode(permissions)}.
        </li>
        <li>
          {username === undefined ? (
            <>
              In your profile repo, open <strong>Settings</strong>,{" "}
              <strong>Secrets and variables</strong>, <strong>Actions</strong>, and save it as a
              secret
            </>
          ) : (
            <NewTab href={newSecretUrl(username)}>Save it as a secret</NewTab>
          )}{" "}
          called <Code>{TOKEN_SECRET}</Code>.
        </li>
      </ol>
      <p className="mt-2 text-xs text-soft">
        {permissions.includes("repo") ? (
          <>
            Treat it like a password. This kind of token can't be limited to reading, so it can also
            change your private repos.
          </>
        ) : (
          "It can only read your profile."
        )}{" "}
        When it expires, make a new one and replace the secret.
      </p>
    </div>
  );
}

function listCode(names: readonly string[]): ReactNode {
  return names.map((name, index) => (
    <span key={name}>
      {index > 0 && " and "}
      <Code>{name}</Code>
    </span>
  ));
}

function Code({ children }: { children: ReactNode }) {
  return <code className="font-mono text-[13px]">{children}</code>;
}

function NewTab({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={BUTTON_STYLES.quiet}>
      {children}
    </a>
  );
}

function Instructions({
  file,
  time,
  username,
  branch,
}: {
  file: ExportFile;
  time: WorkflowTime;
  username: string | undefined;
  branch: Branch;
}) {
  const clock = [time.hour, time.minute].map((part) => String(part).padStart(2, "0")).join(":");
  const about = {
    config: "Says what's on your board.",
    workflow: `Draws the board now, every day at ${clock} UTC, and when the config changes.`,
    readme: "The board shows up once the workflow has run, usually within a minute.",
  };
  const isReadme = file.id === "readme";
  return (
    <p>
      {isReadme ? "Paste into" : "Save as"} <Code>{file.path}</Code>
      <span className="block text-xs text-soft">
        {about[file.id]}{" "}
        {username !== undefined &&
          (isReadme ? (
            <>
              No README yet? <NewTab href={newFileUrl(username, branch, file)}>Create it</NewTab>.
            </>
          ) : (
            <>
              Is it there already?{" "}
              <NewTab href={editFileUrl(username, branch, file)}>Edit it</NewTab>, and paste this
              over it.
            </>
          ))}
      </span>
    </p>
  );
}
