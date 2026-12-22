// The sample texts in the language of the test instance (SENTINEL_E2E_LANGUAGE, Polish by default).
import en from './en.json' with { type: 'json' };
import pl from './pl.json' with { type: 'json' };

export default process.env.SENTINEL_E2E_LANGUAGE === 'en' ? en : pl;
