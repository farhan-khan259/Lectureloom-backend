export class ApiError extends Error {
  constructor(status, message, code = 'REQUEST_FAILED') {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const must = (value, status = 404, message = 'Record not found.') => {
  if (!value) throw new ApiError(status, message);
  return value;
};
