import { Choice, Hint, Row } from "@/components/controls";
import type { Engine } from "@/core/engine/Engine";
import type { StrokeTool } from "@/core/engine/StrokeTool";
import { useStore } from "@/core/store";
import { JettyFields } from "./JettyFields";
import { jettySettings } from "./settings";

export const JettyPanel = ({ engine }: { engine: Engine }) => {
  const s = useStore(jettySettings);
  const tool = engine.tool<StrokeTool>("jetty");
  return (
    <>
      <Row label="Draw" stack>
        <Choice
          value={s.shape}
          options={[
            ["straight", "Straight"],
            ["curve", "Curve"],
          ]}
          onChange={(shape) => {
            tool?.reset();
            jettySettings.patch({ shape });
          }}
        />
      </Row>
      <JettyFields value={s} onChange={jettySettings.patch} />
      <Hint onDone={tool?.finish}>
        Drag from the shore out over the water, or tap points for a jetty with corners. Left and
        right are seen from the shore.
      </Hint>
    </>
  );
};
