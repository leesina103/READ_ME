update private.guide_check_items set removed = true
where item = 'music' and label = '배경음악 고르기' and not removed;
