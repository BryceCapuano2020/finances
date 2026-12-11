export const ErrorText = ({ message }: { message: string }) =>
  message ? (
    <p className="neg small" role="alert">
      {message}
    </p>
  ) : null;
