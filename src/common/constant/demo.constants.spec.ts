import { isDemoEmail } from '@/common/constant/demo.constants';

describe('isDemoEmail', () => {
  it.each([
    'demo@crgp.com',
    ' Demo@CRGP.com ',
    'olivia.hart@aster-demo.example',
    'Anyone@Aster-Demo.Example'
  ])('recognises %p', (email) => {
    expect(isDemoEmail(email)).toBe(true);
  });

  it.each([
    'admin@crgp.com',
    'notdemo@crgp.com',
    'demo+x@crgp.com',
    'demo@crgp.com.example.com',
    'demo@sub.crgp.com',
    'user@aster-demo.example.com',
    'user@notaster-demo.example',
    ''
  ])('does not recognise %p', (email) => {
    expect(isDemoEmail(email)).toBe(false);
  });
});
