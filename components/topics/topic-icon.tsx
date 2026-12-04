import type { SVGProps } from "react";

import { BulbIcon, ScalesIcon } from "@/components/site/icons";
import type { QuoteTheme } from "@/lib/quotes/types";

/**
 * Known themes get a dedicated icon; imported themes use the general topic mark.
 */
const ICONS: Partial<Record<QuoteTheme, (props: SVGProps<SVGSVGElement>) => React.JSX.Element>> = {
  mind: BulbIcon,
  ethics: ScalesIcon,
};

export function TopicIcon({ theme, ...props }: { theme: QuoteTheme } & SVGProps<SVGSVGElement>) {
  const Icon = ICONS[theme] ?? ScalesIcon;
  return <Icon {...props} />;
}
