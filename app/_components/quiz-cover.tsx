import styles from "./quiz-cover.module.css";

export function QuizCover({
  cover,
  image,
  upload,
}: {
  cover: number;
  image?: string;
  upload?: string;
}) {
  const src = upload
    ? "data:image/webp;base64," + upload
    : image
      ? "/api/cover/" + image
      : "";
  if (src)
    return (
      <span
        aria-hidden
        className={styles.cover}
        style={{ backgroundImage: "url(" + src + ")", backgroundSize: "cover" }}
      />
    );
  const atlas = ["landscapes", "symbols", "doors", "rooms"][
    Math.floor(cover / 4)
  ];
  return (
    <span
      aria-hidden
      className={styles.cover}
      data-cover={cover}
      style={
        atlas
          ? {
              backgroundImage: "url(/quiz/" + atlas + "-768.webp)",
              backgroundPosition:
                (cover % 2 ? "100%" : "0%") +
                " " +
                (cover % 4 >= 2 ? "100%" : "0%"),
            }
          : undefined
      }
    />
  );
}
