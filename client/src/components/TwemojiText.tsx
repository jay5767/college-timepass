import { useState } from "react";
import twemoji from "@twemoji/api";

type Segment =
  | { kind: "text"; value: string }
  | { kind: "emoji"; raw: string; code: string };

function tokenizeTwemoji(text: string): Segment[] {
  const segments: Segment[] = [];
  let lastIndex = 0;

  // Use twemoji.replace to capture exact matched emoji substrings and offsets
  twemoji.replace(text, (raw, ...args: unknown[]) => {
    const offset = typeof args[args.length - 2] === "number" ? (args[args.length - 2] as number) : -1;
    if (offset > lastIndex) {
      segments.push({ kind: "text", value: text.slice(lastIndex, offset) });
    }
    const code = twemoji.convert
      .toCodePoint(raw.indexOf("\u200d") < 0 ? raw.replace(/\uFE0F/g, "") : raw)
      .trim();
    if (code) {
      segments.push({ kind: "emoji", raw, code });
    } else {
      segments.push({ kind: "text", value: raw });
    }
    if (offset >= 0) {
      lastIndex = offset + raw.length;
    }
    return raw;
  });

  if (lastIndex < text.length) {
    segments.push({ kind: "text", value: text.slice(lastIndex) });
  }
  return segments;
}

function TwemojiGlyph({
  raw,
  code,
  imgClassName,
}: {
  raw: string;
  code: string;
  imgClassName: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <span className="font-emoji">{raw}</span>;
  }

  return (
    <img
      src={`/twemoji/${code}.svg`}
      alt={raw}
      draggable={false}
      onError={() => setFailed(true)}
      className={`inline-block select-none ${imgClassName}`}
    />
  );
}

export function TwemojiText({
  text,
  imgClassName = "w-[1.15em] h-[1.15em] align-[-0.18em] mx-[0.04em]",
  className = "",
}: {
  text: string;
  imgClassName?: string;
  className?: string;
}) {
  const segments = tokenizeTwemoji(text);
  return (
    <span className={className}>
      {segments.map((seg, idx) =>
        seg.kind === "text" ? (
          <span key={idx}>{seg.value}</span>
        ) : (
          <TwemojiGlyph key={`${idx}-${seg.code}`} raw={seg.raw} code={seg.code} imgClassName={imgClassName} />
        )
      )}
    </span>
  );
}
