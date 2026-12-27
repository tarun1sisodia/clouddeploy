const express = require('express');
const Task = require('../models/task');

const router = express.Router();
const allowed = ['title', 'description', 'status'];

function pick(body) {
  const data = {};
  for (const key of allowed) {
    if (body && body[key] !== undefined) data[key] = body[key];
  }
  return data;
}

router.post('/', async (req, res, next) => {
  try {
    const task = await Task.create(pick(req.body));
    res.status(201).json(task);
  } catch (err) { next(err); }
});

router.get('/', async (req, res, next) => {
  try {
    const filter = {};
    if (typeof req.query.status === 'string' && req.query.status) {
      filter.status = req.query.status;
    }
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const tasks = await Task.find(filter).sort({ createdAt: -1 }).limit(limit);
    res.json({ count: tasks.length, tasks });
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json(task);
  } catch (err) { next(err); }
});

router.put('/:id', async (req, res, next) => {
  try {
    const task = await Task.findByIdAndUpdate(req.params.id, pick(req.body), {
      new: true, runValidators: true
    });
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json(task);
  } catch (err) { next(err); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const task = await Task.findByIdAndDelete(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json({ message: 'Task deleted', id: task.id });
  } catch (err) { next(err); }
});

module.exports = router;
