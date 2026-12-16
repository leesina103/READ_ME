alter table private.guide_checks
  drop constraint guide_checks_item_check,
  add constraint guide_checks_item_check check (item in (
    'water','snacks','tags','papers','pens','notes','audio','entry_time','follow_up','ice_prep',
    'arrival','room','seats','lighting','welcome','rules','intro','practice','ice',
    'first','pause','second','reflection','online','next','thanks'
  ));
