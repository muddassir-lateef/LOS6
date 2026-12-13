// Dashboard → Cabin screens: the two spare screens in each cabin (Intel and Action, pages/Cabin.tsx). Their links to
// copy, and the controls: which set they follow, each Action screen's mode, the map pick going on, messages, keys.
import { CabinLinks, CabinScreens } from "../components/CabinScreens";
import type { useHubState } from "../lib/state";

export function Cabins({ hub }: { hub: ReturnType<typeof useHubState> }) {
  return (
    <div className="cab-tab">
      <CabinLinks />
      <CabinScreens hub={hub} />
    </div>
  );
}
