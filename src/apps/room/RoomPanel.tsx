import { Choice, Hint, Row } from "@/components/controls";
import { useStore } from "@/core/store";
import { FinishFields } from "./FinishFields";
import { roomSettings } from "./settings";

export const RoomPanel = () => {
  const s = useStore(roomSettings);
  return (
    <>
      <Row label="Draw">
        <Choice
          value={s.shape}
          options={[
            ["room", "Room"],
            ["wall", "Single wall"],
          ]}
          onChange={(shape) => roomSettings.patch({ shape })}
        />
      </Row>
      {s.shape === "room" && <FinishFields value={s} onChange={roomSettings.patch} />}
      <Hint>
        {s.shape === "room"
          ? "Drag from corner to corner. It snaps to walls and to other rooms."
          : "Drag from end to end."}
      </Hint>
    </>
  );
};
