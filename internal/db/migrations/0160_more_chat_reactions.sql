-- Preserve historical values. One reaction per member per message is unchanged.
SET LOCAL lock_timeout = '4s';
ALTER TABLE message_reactions
    DROP CONSTRAINT message_reactions_emoji_check,
    ADD CONSTRAINT message_reactions_emoji_check CHECK (emoji IN (
        '❤️', '🔥', '😂', '👍', '💩', '⁉️', '😭', '😡', '👎', '👌', '😁', '🤔', '🙏', '😘', '😍', '🎉', '🤡', '🤝', '😮', '😢', '😎', '😇', '🐺', '😈', '😴', '😜', '🙄', '💔', '😌', '👋', '😩', '😥', '😳', '👀', '🌚', '💯', '💃', '😯', '✅', '🏆', '🤣', '🥳', '🥰', '🤗', '😅', '😬', '🤯', '😱', '💪', '👏', '✨', '🌟', '🥹', '💖', '🫶', '💋', '😋', '😏', '😑', '🤦', '😊', '🚀', '⭐', '🫡', '😄', '🥭', '🌈', '🎁', '💡', '🐱', '🦋', '🍀'
    ));
