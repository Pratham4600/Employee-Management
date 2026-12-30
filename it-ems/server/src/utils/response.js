function ok(res, data = null, message = 'OK', statusCode = 200, meta = undefined) {
  const payload = { success: true, data, message, errors: null };
  if (meta) payload.meta = meta;
  return res.status(statusCode).json(payload);
}

function fail(res, message = 'Request failed', statusCode = 400, errors = null) {
  return res.status(statusCode).json({
    success: false,
    data: null,
    message,
    errors,
  });
}

module.exports = { ok, fail };
