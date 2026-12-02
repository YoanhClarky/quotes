import type { SVGProps } from "react";

import { BulbIcon, ScalesIcon } from "@/components/site/icons";
import type { QuoteTheme } from "@/lib/quotes/types";

/**
 * The icon of each topic. A `Record` over every theme, so adding a topic to QUOTE_THEMES is a
 * compile error here until it has an icon.
 */
const ICONS: Record<QuoteTheme, (props: SVGProps<SVGSVGElement>) => React.JSX.Element> = {
  mind: BulbIcon,
  ethics: ScalesIcon,
};

export function TopicIcon({ theme, ...props }: { theme: QuoteTheme } & SVGProps<SVGSVGElement>) {
  const Icon = ICONS[theme];
  return <Icon {...props} />;
}
