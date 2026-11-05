const NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const MAX_NAME_LENGTH = 40;

export function validateTargetName(name: string): void {
  if (name.length === 0 || name.length > MAX_NAME_LENGTH || !NAME_PATTERN.test(name)) {
    throw new Error(
      `Invalid target name "${name}". Use 1 to ${MAX_NAME_LENGTH} lowercase letters, digits or ` +
        'hyphens, starting with a letter or digit.',
    );
  }
}
