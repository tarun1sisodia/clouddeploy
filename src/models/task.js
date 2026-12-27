const mongoose = require('mongoose');

const taskSchema = new mongoose.Schema({
  title: { type: String, required: [true, 'title is required'], trim: true, maxlength: 120 },
  description: { type: String, default: '', trim: true, maxlength: 1000 },
  status: { type: String, enum: ['todo', 'doing', 'done'], default: 'todo' }
}, { timestamps: true });

module.exports = mongoose.models.Task || mongoose.model('Task', taskSchema);
