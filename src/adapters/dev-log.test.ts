import { errorDetail, logDeveloperDetail } from './dev-log';

describe('developer log (008 FR-024)', () => {
  it('formats errors and other thrown values', () => {
    expect(errorDetail(new Error('boom'))).toBe('Error: boom');
    expect(errorDetail('plain')).toBe('plain');
  });

  it('writes the detail to the local console with its scope', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    logDeveloperDetail('share', new Error('java.io.IOException: boom'));
    expect(warn).toHaveBeenCalledWith('[facebreak:share] Error: java.io.IOException: boom');
    warn.mockRestore();
  });
});
