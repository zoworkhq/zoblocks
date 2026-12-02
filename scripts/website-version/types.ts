export type ChangeClassification = "relevant" | "irrelevant" | "indeterminate";

export type FileSnapshot = Readonly<Record<string, string>>;

export type WebsiteBump = "none" | "patch" | "minor" | "major";
