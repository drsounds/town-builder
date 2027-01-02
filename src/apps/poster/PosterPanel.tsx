import { ImageUp } from "lucide-react";
import { useRef } from "react";
import {
  Button,
  Choice,
  Hint,
  Row,
  Stepper,
  Swatches,
  TextField,
  Toggle,
} from "@/components/controls";
import { POSTER_DESIGNS } from "@/core/doc/types";
import { toast, useStore } from "@/core/store";
import { readPicture } from "./picture";
import { DESIGNS, posterSettings, type PosterLook } from "./settings";

const COLORS = ["#2c5b93", "#b5483a", "#16804a", "#ffd23f", "#f2f0ea", "#26272b"];
const INKS = ["#ffffff", "#26272b", "#ffd23f", "#35e6ff", "#ff4fb0"];
const NO_TEXT = ["picture"];

export const PosterFields = ({
  value,
  onChange,
}: {
  value: PosterLook;
  onChange: (v: Partial<PosterLook>) => void;
}) => {
  const file = useRef<HTMLInputElement>(null);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    try {
      const { image, ratio } = await readPicture(f);
      // Keeps the size it has on the wall, in the picture's own shape.
      const size = Math.sqrt(value.w * value.h);
      onChange({ image, w: size * Math.sqrt(ratio), h: size / Math.sqrt(ratio) });
    } catch {
      toast("This picture can't be read. Try a JPEG or PNG.");
    }
  };
  const scale = (k: number) => onChange({ w: value.w * k, h: value.h * k });
  return (
    <>
      <Row label="Design" stack>
        <Choice
          value={value.design}
          options={POSTER_DESIGNS.map((d) => [d, DESIGNS[d].label])}
          onChange={(design) =>
            onChange({
              ...DESIGNS[design].look,
              design,
              image: undefined,
              // What was typed moves along to the next design.
              ...(value.text && value.text !== DESIGNS[value.design].look.text
                ? { text: value.text }
                : {}),
            })
          }
        />
      </Row>
      {value.design === "picture" && (
        <div className="py-2">
          <input
            ref={file}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="Picture file"
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <Button icon={ImageUp} onClick={() => file.current?.click()}>
            {value.image ? "Another picture" : "Choose a picture"}
          </Button>
        </div>
      )}
      {!NO_TEXT.includes(value.design) && (
        <Row label="Text" stack>
          <TextField
            label="Text on the sign"
            value={value.text}
            onChange={(text) => onChange({ text })}
          />
        </Row>
      )}
      {!["picture", "exit", "sunset", "mountain"].includes(value.design) && (
        <Row label="Colour">
          <Swatches
            value={value.color}
            colors={COLORS}
            label="Sign colour"
            onChange={(color) => onChange({ color })}
          />
        </Row>
      )}
      {!["picture", "exit"].includes(value.design) && (
        <Row label={value.design === "neon" ? "Frame" : "Text colour"}>
          <Swatches
            value={value.ink}
            colors={INKS}
            label="Text colour"
            onChange={(ink) => onChange({ ink })}
          />
        </Row>
      )}
      <Row label="Width">
        <Stepper
          value={value.w}
          min={0.2}
          max={12}
          step={0.1}
          unit=" m"
          onChange={(w) => onChange({ w })}
        />
      </Row>
      <Row label="Height">
        <Stepper
          value={value.h}
          min={0.2}
          max={6}
          step={0.1}
          unit=" m"
          onChange={(h) => onChange({ h })}
        />
      </Row>
      <div className="flex gap-2 py-2">
        <Button onClick={() => scale(1 / 1.25)}>Smaller</Button>
        <Button onClick={() => scale(1.25)}>Larger</Button>
      </div>
    </>
  );
};

export const PosterPanel = () => {
  const s = useStore(posterSettings);
  return (
    <>
      <Toggle
        label="On the outside of the building"
        value={s.outside}
        onChange={(outside) => posterSettings.patch({ outside })}
      />
      <PosterFields value={s} onChange={posterSettings.patch} />
      <Hint>Tap a wall where it should hang.</Hint>
    </>
  );
};
