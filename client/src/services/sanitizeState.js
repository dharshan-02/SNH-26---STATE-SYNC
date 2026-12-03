const privateField=/(password|credential|token|cookie|secret|authorization)/i
export function sanitizeState(value){if(Array.isArray(value))return value.map(sanitizeState);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key])=>!privateField.test(key)).map(([key,item])=>[key,sanitizeState(item)]));return value}
