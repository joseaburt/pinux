import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { basePath, gitConfig } from "./shared";

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <>
          <img src={`${basePath}/logo/light.svg`} alt="pinux" className="h-6 w-auto dark:hidden" />
          <img
            src={`${basePath}/logo/dark.svg`}
            alt="pinux"
            className="hidden h-6 w-auto dark:block"
          />
        </>
      ),
    },
    githubUrl: `https://github.com/${gitConfig.user}/${gitConfig.repo}`,
    links: [
      {
        text: "Changelog",
        url: `https://github.com/${gitConfig.user}/${gitConfig.repo}/blob/${gitConfig.branch}/CHANGELOG.md`,
        external: true,
      },
    ],
  };
}
