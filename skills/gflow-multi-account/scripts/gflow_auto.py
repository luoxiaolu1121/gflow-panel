#!/usr/bin/env python3
"""Run a gflow CLI command with safe multi-account failover."""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import threading
from typing import List, Tuple

CHARGED_UNSAFE_RE = re.compile(
    r"""(?ix)
    (?:"charged"|'charged'|\bcharged)\s*[:=]\s*["']?(?:yes|maybe)\b
    """
)
FAILOVER_TEXT_RE = re.compile(
    r"""(?ix)
    RateLimitError
    | InsufficientCreditsError
    | InsufficientCredits
    | PUBLIC_ERROR_QUOTA
    | \bquota\b
    | not\s+enough\s+credits
    | insufficient\s+credits
    | daily\s+limit
    | limit\s+reached
    | too\s+many\s+requests
    | \b429\b
    | auth(?:entication)?\s+(?:expired|required|failed|revoked)
    | session\s+(?:expired|missing|invalid|signed\s*out)
    | not\s+signed\s+in
    | re-?authenticate
    """
)
WAF_BLOCK_RE = re.compile(
    r"""(?ix)
    WafRejectionError
    | PUBLIC_ERROR_UNUSUAL_ACTIVITY
    | recaptcha.*(?:fail|block|reject)
    | captcha
    """
)


def build_env() -> dict[str, str]:
    env = os.environ.copy()
    if not env.get("GFLOW_CLI_BROWSER_PROXY"):
        proxy = (
            env.get("HTTPS_PROXY")
            or env.get("https_proxy")
            or env.get("HTTP_PROXY")
            or env.get("http_proxy")
        )
        if proxy:
            env["GFLOW_CLI_BROWSER_PROXY"] = proxy
    return env


def find_gflow() -> str | None:
    found = shutil.which("gflow")
    if found:
        return found
    exe = "gflow.exe" if os.name == "nt" else "gflow"
    candidate = os.path.expanduser(os.path.join("~", ".local", "bin", exe))
    return candidate if os.path.exists(candidate) else None


def discover_profiles(gflow_bin: str, env: dict[str, str]) -> List[str]:
    try:
        out = subprocess.check_output(
            [gflow_bin, "auth", "list", "--json"],
            env=env,
            text=True,
            stderr=subprocess.DEVNULL,
            timeout=30,
        )
        data = json.loads(out.strip())
    except Exception:
        return []
    if not isinstance(data, list):
        return []
    default_profiles = [
        str(p["name"]) for p in data if isinstance(p, dict) and p.get("is_default") and p.get("name")
    ]
    other_profiles = [
        str(p["name"])
        for p in data
        if isinstance(p, dict)
        and not p.get("is_default")
        and p.get("cookies_present", True)
        and p.get("name")
    ]
    return default_profiles + other_profiles


def parse_args(argv: List[str]) -> Tuple[List[str] | None, List[str]]:
    parser = argparse.ArgumentParser(
        prog="gflow_auto.py",
        description=(
            "Run a gflow CLI command and automatically fail over across "
            "Google Flow profiles on uncharged quota, rate-limit, "
            "insufficient-credit, or expired-session errors."
        ),
        epilog=(
            "Examples:\n"
            '  gflow_auto.py image t2i "a sunlit studio desk" --aspect 16:9\n'
            '  gflow_auto.py video t2v "slow dolly shot" --aspect 16:9\n'
            '  gflow_auto.py --profiles studio-main,team-backup image t2i "a lantern"'
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument(
        "--profiles",
        default=None,
        help="Optional comma-separated profile rotation order. Defaults to auto-discovery via `gflow auth list --json`.",
    )
    args, cmd_args = parser.parse_known_args(argv)
    if cmd_args and cmd_args[0] == "--":
        cmd_args = cmd_args[1:]
    if not cmd_args:
        parser.error('Provide a gflow subcommand to run, e.g. image t2i "prompt".')
    profiles = None
    if args.profiles is not None:
        profiles = [p.strip() for p in args.profiles.split(",") if p.strip()]
        if not profiles:
            parser.error("--profiles must include at least one profile name.")
    return profiles, cmd_args


def has_explicit_profile(cmd_args: List[str]) -> bool:
    return any(arg == "--profile" or arg.startswith("--profile=") for arg in cmd_args)


def run_and_tee(cmd: List[str], env: dict[str, str]) -> Tuple[int, str]:
    chunks: List[str] = []
    lock = threading.Lock()
    proc = subprocess.Popen(
        cmd,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        bufsize=1,
    )

    def pump(stream, target) -> None:
        if stream is None:
            return
        for line in iter(stream.readline, ""):
            target.write(line)
            target.flush()
            with lock:
                chunks.append(line)
        stream.close()

    t_out = threading.Thread(target=pump, args=(proc.stdout, sys.stdout), daemon=True)
    t_err = threading.Thread(target=pump, args=(proc.stderr, sys.stderr), daemon=True)
    t_out.start()
    t_err.start()
    rc = proc.wait()
    t_out.join()
    t_err.join()
    return rc, "".join(chunks)


def classify_failure(rc: int, output: str) -> Tuple[bool, str]:
    if CHARGED_UNSAFE_RE.search(output):
        return False, "error reports charged=yes/maybe (stopping to prevent double-billing)"
    if rc == 2:
        return False, "usage/argument error (exit 2)"
    if rc == 10 or WAF_BLOCK_RE.search(output):
        return False, "WAF/reCAPTCHA block detected (stopping to protect remaining accounts)"
    if rc == 4:
        return True, "rate limit or quota exhausted (exit 4)"
    if rc == 3:
        return True, "auth error (exit 3)"
    if FAILOVER_TEXT_RE.search(output):
        return True, "quota, credit, rate-limit, or session error detected"
    return False, f"non-failover error (exit {rc})"


def main(argv: List[str] | None = None) -> int:
    profiles, cmd_args = parse_args(sys.argv[1:] if argv is None else argv)
    gflow_bin = find_gflow()
    if not gflow_bin:
        print("gflow executable not found. Install it with: uv tool install gflow-cli", file=sys.stderr)
        return 127

    env = build_env()
    if has_explicit_profile(cmd_args):
        rc, _ = run_and_tee([gflow_bin, *cmd_args], env)
        return rc

    if profiles is None:
        profiles = discover_profiles(gflow_bin, env)
        if not profiles:
            print("No authenticated gflow profiles found. Run: gflow auth login --browser chrome", file=sys.stderr)
            return 3

    last_rc = 1
    for idx, profile in enumerate(profiles, start=1):
        cmd = [gflow_bin, *cmd_args, "--profile", profile]
        print(f"[gflow_auto] ({idx}/{len(profiles)}) trying profile: {profile}", file=sys.stderr)
        rc, output = run_and_tee(cmd, env)
        if rc == 0:
            print(f"[gflow_auto] succeeded with profile: {profile}", file=sys.stderr)
            return 0
        last_rc = rc
        should_failover, reason = classify_failure(rc, output)
        if not should_failover:
            print(f"[gflow_auto] stopping on profile '{profile}': {reason}", file=sys.stderr)
            return rc
        if idx < len(profiles):
            print(
                f"[gflow_auto] profile '{profile}' failed ({reason}); switching to next profile...",
                file=sys.stderr,
            )
        else:
            print(
                f"[gflow_auto] profile '{profile}' failed ({reason}); no more profiles left.",
                file=sys.stderr,
            )
    return last_rc


if __name__ == "__main__":
    raise SystemExit(main())
