"use client";

import { IconButton } from "./client";

// "cover" crops to a square headshot; "contain" keeps the whole image on a transparent square.
export async function cropHeadshot(file, fit = "cover") {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
        throw new Error("Choose a JPEG, PNG or WebP image under 8 MB.");
    }
    const image = await createImageBitmap(file);
    try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 144;
        const context = canvas.getContext("2d");
        if (fit === "contain") {
            const scale = 144 / Math.max(image.width, image.height);
            const width = image.width * scale, height = image.height * scale;
            context.drawImage(image, (144 - width) / 2, (144 - height) / 2, width, height);
        } else {
            const side = Math.min(image.width, image.height);
            context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 144, 144);
        }
        const avatar = canvas.toDataURL("image/webp", .82);
        if (avatar.length > 32000) throw new Error("This image is too detailed. Choose another headshot.");
        return avatar;
    } finally {
        image.close();
    }
}

export function Headshot({ id, label, avatar, name, disabled, onChange, run, fit, placeholder }) {
    return <div className="headshot-field">
        <label htmlFor={id}>{label}</label>
        <div>
            {avatar ? <img src={avatar} alt="" width={48} height={48} style={fit === "contain" ? { objectFit: "contain" } : undefined} />
                : <span aria-hidden="true">{placeholder ?? (name?.slice(0, 1).toUpperCase() || "?")}</span>}
            <input id={id} type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled} onChange={event => {
                const file = event.target.files[0];
                event.target.value = "";
                if (file) run(async () => onChange(await cropHeadshot(file, fit)));
            }} />
            {avatar && <IconButton icon="trash" label="Remove image" danger disabled={disabled} onClick={() => onChange("")} />}
        </div>
    </div>;
}
