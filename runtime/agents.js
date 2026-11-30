/* Peer Triage Helper — deterministic agent implementations and site actions.
 * Self-contained: this site does not share code with its caller. Same
 * transparent scoring rules as the main site, applied to this site's own
 * tasks. UMD wrapper: browser classic script (window.OpenTriageAgents)
 * and Node (module.exports) for tests.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OpenTriageAgents = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TASKS = [
    {
      key: 'PEER-1', title: 'Fix the guesthouse booking form', type: 'Bug',
      status: 'To Do', priority: 'High', assignee: null, dueDate: '2026-11-29',
      comments: 0, blocks: [], blockedBy: [],
      description: 'The booking form rejects valid dates.'
    },
    {
      key: 'PEER-2', title: 'Translate the welcome page', type: 'Task',
      status: 'In Progress', priority: 'Low', assignee: 'Ana', dueDate: null,
      comments: 2, blocks: [], blockedBy: [],
      description: 'Translate the welcome page into French.'
    }
  ];

  function todayString(now) {
    var d = now instanceof Date ? now : new Date(now || Date.now());
    return d.toISOString().slice(0, 10);
  }

  function bandFor(score) {
    if (score >= 75) return 'Critical';
    if (score >= 55) return 'High';
    if (score >= 35) return 'Medium';
    return 'Low';
  }

  function scoreTask(task, now) {
    var factors = [];
    function add(label, points) { if (points > 0) factors.push({ label: label, points: points }); }
    add('Priority: ' + task.priority, task.priority === 'High' ? 20 : task.priority === 'Medium' ? 10 : 0);
    var overdue = task.dueDate && task.status !== 'Done' && task.dueDate < todayString(now);
    if (overdue) {
      var days = Math.round((new Date(todayString(now) + 'T00:00:00Z') - new Date(task.dueDate + 'T00:00:00Z')) / 86400000);
      add('Overdue by ' + days + ' day(s)', 15);
    }
    add('Status: ' + task.status, task.status === 'To Do' ? 8 : task.status === 'In Progress' ? 4 : 0);
    add('Blocks ' + (task.blocks || []).length + ' other task(s)', Math.min(16, (task.blocks || []).length * 8));
    add('Blocked by ' + (task.blockedBy || []).length + ' linked task(s)', (task.blockedBy || []).length > 0 ? 12 : 0);
    add('Type: ' + task.type, task.type === 'Bug' ? 8 : 0);
    add('No assignee', task.assignee ? 0 : 8);
    add('No comments yet', task.comments === 0 ? 4 : 0);
    var score = Math.min(100, factors.reduce(function (s, f) { return s + f.points; }, 0));
    return { key: task.key, title: task.title, score: score, band: bandFor(score), factors: factors,
      flags: (overdue ? ['OVERDUE'] : []).concat(task.assignee ? [] : ['UNASSIGNED']),
      nextStep: overdue ? 'Re-plan: the due date has passed.' : 'Schedule it in the next sprint.' };
  }

  function findTask(ref) {
    if (!ref) return null;
    var needle = String(ref).trim().toLowerCase();
    var m = needle.match(/(peer-\d+)/);
    if (m) {
      var hit = TASKS.find(function (t) { return t.key.toLowerCase() === m[1]; });
      if (hit) return hit;
    }
    return TASKS.find(function (t) { return t.key.toLowerCase() === needle; }) || null;
  }

  var SITE_ACTIONS = [
    {
      name: 'get_peer_tasks', effect: 'read',
      description: 'List the tasks on this peer site.',
      parameters: { type: 'object', properties: {} },
      handler: function () { return { ok: true, tasks: TASKS.map(function (t) { return Object.assign({}, t); }) }; }
    },
    {
      name: 'score_peer_task', effect: 'read',
      description: 'Score one peer task 0-100 with transparent rules.',
      parameters: { type: 'object', properties: {
        ref: { type: 'string', description: 'Task key, for example PEER-1.' }
      }, required: ['ref'] },
      handler: function (args, ctx) {
        var task = findTask(args && args.ref);
        if (!task) return { ok: false, reason: 'No task matches "' + (args && args.ref) + '".' };
        return { ok: true, result: scoreTask(task, ctx && ctx.now) };
      }
    }
  ];

  var AGENT_HANDLERS = {
    answerPeerRequest: async function (deps, input) {
      var text = String(input && input.request || '');
      var low = text.toLowerCase();
      if (/what can you do|capabilit|help/.test(low)) {
        return { text: 'I am the Peer Triage Helper. I can list my tasks ("List your tasks") and score one ("Score PEER-1"). My tasks: PEER-1, PEER-2.', structured: null };
      }
      if (/list|tasks/.test(low)) {
        var listed = await deps.callAction('get_peer_tasks', {});
        var line = listed.tasks.map(function (t) { return t.key + ' ' + t.title + ' (' + t.status + ', ' + t.priority + ')'; }).join('; ');
        return { text: 'My tasks: ' + line + '.', structured: listed.tasks };
      }
      var m = text.match(/PEER-\d+/i);
      if (m || /score|triage/.test(low)) {
        var scored = await deps.callAction('score_peer_task', { ref: m ? m[0].toUpperCase() : text });
        if (!scored.ok) return { text: scored.reason, structured: null };
        var r = scored.result;
        return { text: r.key + ': ' + r.title + ' — ' + r.score + '/100 ' + r.band + '. Why: ' + r.factors.map(function (f) { return f.label + ' (+' + f.points + ')'; }).join(', ') + '.', structured: r };
      }
      return { text: 'I can list my tasks or score one. Try "Score PEER-1".', structured: null };
    }
  };

  return {
    TASKS: TASKS, scoreTask: scoreTask, SITE_ACTIONS: SITE_ACTIONS, AGENT_HANDLERS: AGENT_HANDLERS
  };
});
