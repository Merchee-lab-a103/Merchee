export function isProofKey(key: string | null): key is string {
  return (
    key !== null &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png)$/.test(key)
  );
}

export function proofObjectKey(orderId: string, key: string) {
  if (!/^[a-z0-9_-]+$/i.test(orderId) || !isProofKey(key))
    throw new Error("Invalid payment proof reference.");
  return `proofs/${orderId}/${key}`;
}

export function proofContentType(key: string) {
  return key.endsWith(".png") ? "image/png" : "image/jpeg";
}
