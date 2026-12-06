import { existsSync } from "node:fs";
import { join } from "node:path";
import { Callout } from "fumadocs-ui/components/callout";

/**
 * A video from `public/videos/`. The renders are generated and not committed, so when the file is missing the page says
 * how to make it instead of showing a broken player.
 */
export function Video({ file, title, project }: { file: string; title: string; project: string }) {
  if (!existsSync(join(process.cwd(), "public", "videos", file))) {
    return (
      <Callout type="info" title={title}>
        This video is rendered locally and is not in the repository: see{" "}
        <code>videos/{project}/README.md</code>.
      </Callout>
    );
  }
  return (
    <video
      src={`/videos/${file}`}
      title={title}
      controls
      preload="metadata"
      className="my-6 w-full rounded-lg border bg-fd-card"
    />
  );
}
