"use client";

export async function cropHeadshot(file) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
        throw new Error("Choose a JPEG, PNG or WebP image under 8 MB.");
    }
    const image = await createImageBitmap(file);
    try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 144;
        const side = Math.min(image.width, image.height);
        canvas.getContext("2d").drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 144, 144);
        const avatar = canvas.toDataURL("image/webp", .82);
        if (avatar.length > 32000) throw new Error("This image is too detailed. Choose another headshot.");
        return avatar;
    } finally {
        image.close();
    }
}

export function Headshot({ id, label, avatar, name, disabled, onChange, run }) {
    return <div className="headshot-field">
        <label htmlFor={id}>{label}</label>
        <div>
            {avatar ? <img src={avatar} alt="" width={48} height={48} />
                : <span aria-hidden="true">{name?.slice(0, 1).toUpperCase() || "?"}</span>}
            <input id={id} type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled} onChange={event => {
                const file = event.target.files[0];
                event.target.value = "";
                if (file) run(async () => onChange(await cropHeadshot(file)));
            }} />
            {avatar && <button type="button" className="secondary" disabled={disabled} onClick={() => onChange("")}>Remove</button>}
        </div>
    </div>;
}
