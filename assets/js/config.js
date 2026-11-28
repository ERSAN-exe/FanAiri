(function () {
  const FA = (window.FA = window.FA || {});

  FA.config = {
    palette: ['#FFAACC', '#33CCBB', '#88DD44', '#FFCCAA', '#99CCFF', '#99EEDD'],

    profile: [
      { label: '姓名', value: '桃井爱莉' },
      { label: '英文名', value: 'Momoi Airi' },
      { label: '团队', value: 'MORE MORE JUMP!' },
      { label: '生日', value: '3 月 19 日' },
      { label: '身高', value: '156 cm' },
      { label: '学校', value: '宫益坂女子学园 3 年 E 组' },
      { label: 'CV', value: '降幡 爱' },
      { label: '应援色', value: '#FFAACC' },
      { label: '爱好', value: '研究偶像、购物' },
      { label: '特长', value: '料理、照顾小孩' },
      { label: '喜欢', value: '和菓子' },
      { label: '不擅长', value: '动物肝脏' },
      { label: '弱点', value: '猫（过敏）' },
    ],

    intro: [
      '桃井爱莉是宫益坂女子学园三年级学生，也是游戏内组合 MORE MORE JUMP! 的成员 她曾经以偶像组合「QT」成员的身份活动，并频繁出现在各类综艺节目中 ',
      '综艺工作渐渐占满了她的时间，让她觉得自己离「站上舞台的偶像」越来越远，最终选择退出事务所 后来，在宫益坂的天台上，MMJ就这样诞生了  ',
      '有着自信、强势的一面，同时对偶像的工作有着爱、热情和强烈的自豪感对后辈有些严厉，但也是一个可靠的人 ',
    ],

    keywords: ['快乐每一天', '终极小猫爱好者', '很会照顾大家', '偶像热爱', '妈妈'],

    limits: {
      topicTitle: 60,
      topicBody: 2000,
      replyBody: 800,
      workTitle: 60,
      workDesc: 500,
    },

    placeholder: {
      hero: '立绘',
      card: '卡面预览',
    },
  };
})();
