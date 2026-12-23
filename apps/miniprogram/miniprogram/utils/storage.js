// Phone storage that never throws: a full or blocked storage only means nothing is remembered.

function read(key, fallback) {
  try {
    const value = wx.getStorageSync(key);
    return value === "" || value === undefined || value === null ? fallback : value;
  } catch (error) {
    return fallback;
  }
}

/** Returns false when the value could not be stored */
function write(key, value) {
  try {
    wx.setStorageSync(key, value);
    return true;
  } catch (error) {
    return false;
  }
}

function remove(key) {
  try {
    wx.removeStorageSync(key);
  } catch (error) {
    // Nothing to do
  }
}

module.exports = { read, remove, write };
