const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });

const CATEGORIES = ['ID card', 'Wallet', 'Phone', 'Keys', 'Bag', 'Other'];

const LostItem = model('LostItem', new Schema({
  type: { type: String, enum: ['lost', 'found'], required: true },
  title: { type: String, required: true, maxlength: 80 },
  description: { type: String, default: '', maxlength: 500 },
  category: { type: String, enum: CATEGORIES, required: true },
  location: { type: String, required: true, maxlength: 80 },
  date: { type: Date, required: true },
  reporter: id('User'),
  status: { type: String, enum: ['open', 'returned'], default: 'open' },
  claims: [{ by: id('User'), message: { type: String, maxlength: 300 }, at: { type: Date, default: Date.now } }],
  image: { type: Buffer, select: false },
  imageType: { type: String, default: '' },
  hasImage: { type: Boolean, default: false },
}, { timestamps: true }));

LostItem.CATEGORIES = CATEGORIES;
module.exports = LostItem;
