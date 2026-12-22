# Loads the messages in Sentinel's language ($DIR is the checkout); Polish when the language cannot be read.
source "$DIR/scripts/locales/pl.sh"
T_LANGUAGE="$(node "$DIR/scripts/language.mjs" 2>/dev/null)"
[[ "$T_LANGUAGE" == en ]] && source "$DIR/scripts/locales/en.sh"
